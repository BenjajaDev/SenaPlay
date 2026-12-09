import { MIN_LANDMARK_FRAMES } from '../domain/extractionConfig';
import { buildLandmarksPayload, jpegBodyBytes, payloadBytes } from '../domain/landmarksPayload';
import { chooseRecognitionPath } from '../domain/recognitionPath';
import { buildPrimaryRecord, buildShadowRecord } from '../domain/shadowLog';

// Estados del extractor en los que NO tiene sentido anotar un error: todavía no corresponde.
const SILENT_STATES = new Set(['off', 'cargando', undefined, null]);

/**
 * Clasifica un tramo con movimiento eligiendo el camino (JPEG, sombra o landmarks).
 *
 * Reglas que no se rompen:
 *  - Con los dos flags apagados es EXACTAMENTE el camino de antes: POST /clasificar_frames.
 *  - En sombra, la persona ve siempre el resultado del JPEG; los landmarks viajan DESPUÉS de
 *    que el JPEG respondió (así no compiten por la red ni alteran su latencia) y nada de lo
 *    que pase con ellos puede lanzar un error hacia quien llama.
 *  - En principal, cualquier fallo (extractor, presupuesto, servidor, red, respuesta rara)
 *    cae al JPEG sin que la persona lo note.
 *
 * Latencia, por camino (comparables): desde que la app recibe el tramo del visor hasta la
 * respuesta. En landmarks se suma lo que el visor y la app tardaron en dejarlos listos
 * (`prepMs`), porque ese costo no existe en el camino JPEG.
 *
 * @param {object} deps
 *  api: createRecognitionApi(...) · getState(): { primaryOn, shadowOn, capability, extractorState }
 *  requestJpegFrames(id): Promise<string[]> (el visor guarda los JPEG del tramo en modo principal)
 *  log: { append(record) } · now(): ms
 */
export function createTramoRecognizer({ api, getState, requestJpegFrames, log, now = () => Date.now() }) {
  let shadowBusy = false;

  const safeAppend = (record) => {
    try {
      return Promise.resolve(log.append(record)).catch(() => {});
    } catch {
      return Promise.resolve();
    }
  };

  async function jpegFramesOf(msg) {
    if (Array.isArray(msg.frames) && msg.frames.length) return msg.frames;
    return requestJpegFrames(msg.id);
  }

  function landmarkFrames(msg, capability) {
    const info = msg.landmarks;
    if (!info || info.estado !== 'ok' || !Array.isArray(info.frames)) throw new Error('El tramo no trae landmarks');
    if (info.frames.length < MIN_LANDMARK_FRAMES) throw new Error(`Solo ${info.frames.length} cuadros con landmarks`);
    if (info.frames.length > capability.maxFrames) throw new Error('Más cuadros que el máximo del servidor');
    return info.frames;
  }

  /** Arma el cuerpo y mide cuánto costó dejarlo listo. */
  function preparePayload(msg, capability) {
    const started = now();
    const frames = landmarkFrames(msg, capability);
    const fps = msg.landmarks.fps > 0 ? msg.landmarks.fps : msg.fps;
    const payload = buildLandmarksPayload({ frames, fps, perfil: capability });
    return { payload, prepMs: (msg.landmarks.prepMs || 0) + (now() - started) };
  }

  async function sendLandmarks(msg, capability) {
    let prepMs = 0;
    const started = now();
    try {
      const prepared = preparePayload(msg, capability);
      prepMs = prepared.prepMs;
      const requestStarted = now();
      try {
        const data = await api.classifyLandmarks(prepared.payload);
        const reqMs = now() - requestStarted;
        return { ok: true, ms: prepMs + reqMs, prepMs, reqMs, data, bytes: payloadBytes(prepared.payload) };
      } catch (error) {
        return { ok: false, ms: prepMs + (now() - requestStarted), error };
      }
    } catch (error) {
      return { ok: false, ms: now() - started, error };
    }
  }

  async function classifyJpegPath(msg) {
    return api.classifyJpeg(await jpegFramesOf(msg), msg.fps);
  }

  async function runShadow(msg, jpegResult, t0, capability) {
    if (shadowBusy) return;
    shadowBusy = true;
    try {
      const lm = await sendLandmarks(msg, capability);
      const record = buildShadowRecord({
        id: msg.id || String(t0),
        at: new Date(t0).toISOString(),
        jpeg: jpegResult,
        lm,
        extraction: msg.landmarks,
        bytes: { jpeg: Array.isArray(msg.frames) ? jpegBodyBytes(msg.frames, msg.fps) : null, lm: lm.bytes ?? null },
      });
      await safeAppend(record);
    } catch {
      /* la sombra nunca afecta al reconocimiento */
    } finally {
      shadowBusy = false;
    }
  }

  async function classifyShadow(msg, t0, capability) {
    let jpegResult;
    try {
      const data = await classifyJpegPath(msg);
      jpegResult = { ok: true, ms: now() - t0, data };
    } catch (error) {
      jpegResult = { ok: false, ms: now() - t0, error };
    }
    void runShadow(msg, jpegResult, t0, capability); // sin await: la persona no espera a la sombra
    if (!jpegResult.ok) throw jpegResult.error;
    return jpegResult.data;
  }

  async function classifyPrimary(msg, t0, capability) {
    const lm = await sendLandmarks(msg, capability);
    const extraction = msg.landmarks;
    if (lm.ok) {
      void safeAppend(buildPrimaryRecord({ id: msg.id || String(t0), at: new Date(t0).toISOString(), lm, extraction, bytes: { lm: lm.bytes } }));
      return lm.data;
    }
    void safeAppend(
      buildPrimaryRecord({ id: msg.id || String(t0), at: new Date(t0).toISOString(), lm, fallbackReason: lm.error, extraction }),
    );
    return classifyJpegPath(msg); // respaldo automático
  }

  /** Anota por qué un tramo no pudo usar el camino nuevo aunque algún flag lo pedía. */
  function noteUnavailable(state, msg, t0, reason) {
    if (!state.primaryOn && !state.shadowOn) return;
    if (SILENT_STATES.has(state.extractorState)) return;
    const at = new Date(t0).toISOString();
    const id = msg.id || String(t0);
    const failure = { ok: false, ms: 0, error: reason };
    if (state.primaryOn) void safeAppend(buildPrimaryRecord({ id, at, lm: failure, fallbackReason: reason, extraction: msg.landmarks }));
    else void safeAppend(buildShadowRecord({ id, at, jpeg: null, lm: failure, extraction: msg.landmarks }));
  }

  return {
    async classify(msg) {
      const t0 = now();
      let state;
      try {
        state = getState();
      } catch {
        state = { primaryOn: false, shadowOn: false, capability: null, extractorState: 'off' };
      }
      const choice = chooseRecognitionPath({ ...state, tramoLandmarks: msg.landmarks });
      if (choice.path === 'landmarks') return classifyPrimary(msg, t0, state.capability);
      if (choice.path === 'shadow') return classifyShadow(msg, t0, state.capability);
      noteUnavailable(state, msg, t0, choice.reason);
      return classifyJpegPath(msg);
    },
  };
}
