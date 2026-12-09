import { TIMEOUTS_MS } from '../domain/extractionConfig';
import { parseCapability } from '../domain/recognitionPath';

// Llamadas al servidor de IA para los tramos con movimiento. Cada una con su tope de
// tiempo; todas lanzan Error ante cualquier problema (HTTP, red, respuesta rara) y quien
// llama decide si cae al otro camino.

function validResponse(data) {
  return (
    data &&
    typeof data['seña'] === 'string' &&
    typeof data.confianza === 'number' &&
    typeof data.es_seña === 'boolean'
  );
}

export function createRecognitionApi({ baseUrl, fetchFn = (...args) => fetch(...args) }) {
  async function postJson(path, body, timeoutMs) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const response = await fetchFn(`${baseUrl}${path}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
        signal: controller.signal,
      });
      if (!response.ok) {
        let detail = '';
        try {
          const json = await response.json();
          detail = typeof json?.detail === 'string' ? `: ${json.detail}` : '';
        } catch {
          /* sin cuerpo útil */
        }
        throw new Error(`HTTP ${response.status}${detail}`);
      }
      const data = await response.json();
      if (!validResponse(data)) throw new Error('Respuesta inesperada del servidor');
      return data;
    } catch (error) {
      if (error?.name === 'AbortError') throw new Error(`Sin respuesta en ${Math.round(timeoutMs / 1000)} s`);
      throw error;
    } finally {
      clearTimeout(timer);
    }
  }

  return {
    /** GET / → capacidad de landmarks ({ ok, … } de parseCapability). Nunca lanza. */
    async fetchCapability(timeoutMs = TIMEOUTS_MS.capability) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs);
      try {
        const response = await fetchFn(`${baseUrl}/`, { signal: controller.signal });
        if (!response.ok) return { ok: false, reason: `HTTP ${response.status}` };
        return parseCapability(await response.json());
      } catch (error) {
        return { ok: false, reason: error?.name === 'AbortError' ? 'Sin respuesta del servidor' : String(error?.message || error) };
      } finally {
        clearTimeout(timer);
      }
    },
    classifyJpeg: (frames, fps) => postJson('/clasificar_frames', { frames, fps }, TIMEOUTS_MS.jpeg),
    classifyLandmarks: (payload) => postJson('/clasificar_landmarks', payload, TIMEOUTS_MS.landmarks),
  };
}
