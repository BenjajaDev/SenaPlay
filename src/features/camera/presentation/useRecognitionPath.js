import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createRecognitionApi } from '../data/landmarksApi';
import { extractionStatus } from '../data/extractionStatus';
import { shadowLog } from '../data/shadowLogRepository';
import { createTramoRecognizer } from '../data/tramoRecognizer';
import {
  EXTRACTION_BUDGET,
  FLAG_PRIMARY,
  FLAG_SHADOW,
  TASKS_VISION_BASE_URL,
  TIMEOUTS_MS,
} from '../domain/extractionConfig';
import { desiredExtractorMode } from '../domain/recognitionPath';
import { useRemoteConfig } from '../../remoteConfig/presentation/RemoteConfigProvider';

const RETRY_CAPABILITY_MS = 30 * 1000;

// El visor se carga desde https://localhost (baseUrl del WebView). Con un servidor de IA en
// http (el dev server en la WiFi) su fetch del modelo sería «contenido mixto» y Android lo
// bloquea. Solo en ese caso se permite; con https (el Space) no cambia nada.
export const mixedContentModeFor = (serverUrl) => (/^http:/i.test(serverUrl || '') ? 'always' : undefined);

/**
 * Cableado del camino de reconocimiento de los tramos con movimiento: lee los flags remotos
 * (camera.onDeviceLandmarksShadow / camera.onDeviceLandmarks), le pregunta al servidor si
 * habla /clasificar_landmarks, configura el extractor del visor y clasifica cada tramo.
 *
 * Con los dos flags apagados (por defecto) no hace nada: no pide nada al servidor, no toca el
 * visor y `clasificarTramo` manda los cuadros JPEG igual que siempre. La lógica vive en
 * data/ y domain/ (probada con Jest); esto solo la conecta a React y al WebView.
 */
export default function useRecognitionPath({ webRef, serverUrl }) {
  const { isEnabled } = useRemoteConfig();
  const primaryOn = isEnabled(FLAG_PRIMARY);
  const shadowOn = isEnabled(FLAG_SHADOW);
  const [capability, setCapability] = useState(null);

  const live = useRef({ primaryOn, shadowOn, capability, extractorState: 'off' });
  live.current.primaryOn = primaryOn;
  live.current.shadowOn = shadowOn;
  live.current.capability = capability;

  const viewerReady = useRef(false);
  const extractorTouched = useRef(false); // con los flags apagados el visor ni se entera
  const pendingJpeg = useRef(new Map());
  const api = useMemo(() => createRecognitionApi({ baseUrl: serverUrl }), [serverUrl]);

  // ── ¿El servidor habla /clasificar_landmarks? ──
  useEffect(() => {
    if (!primaryOn && !shadowOn) return undefined;
    let mounted = true;
    let timer = null;
    const load = async () => {
      const result = await api.fetchCapability();
      if (!mounted) return;
      setCapability(result);
      extractionStatus.set({ server: serverUrl, capability: result });
      if (!result.ok) timer = setTimeout(load, RETRY_CAPABILITY_MS);
    };
    void load();
    return () => {
      mounted = false;
      clearTimeout(timer);
    };
  }, [api, serverUrl, primaryOn, shadowOn]);

  // ── Modo del extractor en el visor ──
  const mode = desiredExtractorMode({ primaryOn, shadowOn, capability });
  const applyConfig = useCallback(() => {
    if (!viewerReady.current) return;
    if (mode === 'off' && !extractorTouched.current) return;
    extractorTouched.current = true;
    const config =
      mode === 'off' || !capability?.ok
        ? { modo: 'off' }
        : {
            modo: mode,
            perfil: { pose_indices: capability.poseIndices, cara_indices: capability.caraIndices },
            confianzas: { deteccion: capability.detectionConfidence, landmarks: capability.landmarksConfidence },
            visionUrl: TASKS_VISION_BASE_URL,
            task: { url: `${serverUrl}${capability.task.path}`, bytes: capability.task.bytes, sha256: capability.task.sha256 },
            presupuesto: {
              ventana: EXTRACTION_BUDGET.windowSize,
              medianaMs: EXTRACTION_BUDGET.medianFrameMs,
              unicoMs: EXTRACTION_BUDGET.maxSingleFrameMs,
            },
          };
    webRef.current?.injectJavaScript(`configurarExtractor(${JSON.stringify(config)}); true;`);
  }, [mode, capability, serverUrl, webRef]);

  useEffect(() => {
    applyConfig();
  }, [applyConfig]);

  const onViewerLoaded = useCallback(() => {
    viewerReady.current = true;
    live.current.extractorState = 'off'; // un visor recién cargado no tiene extractor
    applyConfig();
  }, [applyConfig]);

  // ── JPEG bajo demanda (el visor no los manda en modo principal) ──
  const requestJpegFrames = useCallback(
    (id) =>
      new Promise((resolve, reject) => {
        const timer = setTimeout(() => {
          pendingJpeg.current.delete(id);
          reject(new Error('El visor no entregó los cuadros'));
        }, TIMEOUTS_MS.jpegFromWebView);
        pendingJpeg.current.set(id, { resolve, reject, timer });
        webRef.current?.injectJavaScript(`enviarTramoJpeg(${JSON.stringify(id)}); true;`);
      }),
    [webRef],
  );

  const recognizer = useMemo(
    () =>
      createTramoRecognizer({
        api,
        getState: () => ({ ...live.current }),
        requestJpegFrames,
        log: shadowLog,
      }),
    [api, requestJpegFrames],
  );

  /** Mensajes del visor propios del extractor. true si lo manejó. */
  const handleMessage = useCallback((msg) => {
    if (msg.tipo === 'extractor-estado') {
      live.current.extractorState = msg.estado;
      extractionStatus.set({ extractor: msg });
      return true;
    }
    if (msg.tipo === 'tramo-jpeg') {
      const pending = pendingJpeg.current.get(msg.id);
      if (pending) {
        clearTimeout(pending.timer);
        pendingJpeg.current.delete(msg.id);
        if (Array.isArray(msg.frames) && msg.frames.length) pending.resolve(msg.frames);
        else pending.reject(new Error('El visor ya no tiene los cuadros'));
      }
      return true;
    }
    return false;
  }, []);

  useEffect(() => {
    const pending = pendingJpeg.current;
    return () => pending.forEach((entry) => clearTimeout(entry.timer));
  }, []);

  return {
    onViewerLoaded,
    handleMessage,
    classifyTramo: recognizer.classify,
    mixedContentMode: mixedContentModeFor(serverUrl),
  };
}
