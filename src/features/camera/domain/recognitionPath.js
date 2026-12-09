// Qué camino usa cada tramo de movimiento y qué anunció el servidor (JS puro).

import { PAYLOAD_VERSION } from './extractionConfig';

const isIndexList = (list, max) =>
  Array.isArray(list) && list.length > 0 && list.every((n) => Number.isInteger(n) && n >= 0 && n < max);

const isRatio = (n) => typeof n === 'number' && n > 0 && n <= 1;

/**
 * Lee el campo `landmarks` de GET / del servidor. Si falta o no es lo que esta app sabe
 * hablar, devuelve { ok: false, reason }: el servidor no anuncia la capacidad y la app
 * se queda en el camino JPEG.
 */
export function parseCapability(root) {
  const lm = root && typeof root === 'object' ? root.landmarks : null;
  if (!lm || typeof lm !== 'object') return { ok: false, reason: 'El servidor no anuncia landmarks' };
  if (lm.version !== PAYLOAD_VERSION) return { ok: false, reason: `Versión de landmarks no soportada: ${lm.version}` };
  if (typeof lm.spec_id !== 'string' || !lm.spec_id) return { ok: false, reason: 'Falta spec_id' };
  if (!isIndexList(lm.pose_indices, 33)) return { ok: false, reason: 'pose_indices inválido' };
  if (!isIndexList(lm.cara_indices, 478)) return { ok: false, reason: 'cara_indices inválido' };
  if (!Number.isInteger(lm.max_cuadros) || lm.max_cuadros < 1) return { ok: false, reason: 'max_cuadros inválido' };
  const extraction = lm.extraccion || {};
  if (!isRatio(extraction.confianza_deteccion) || !isRatio(extraction.confianza_landmarks)) {
    return { ok: false, reason: 'Faltan las confianzas de extracción' };
  }
  const task = lm.modelo_task;
  if (
    !task ||
    typeof task.ruta !== 'string' ||
    !task.ruta.startsWith('/') ||
    !Number.isInteger(task.bytes) ||
    task.bytes <= 0 ||
    !/^[0-9a-f]{64}$/.test(String(task.sha256))
  ) {
    return { ok: false, reason: 'El servidor no sirve el modelo de MediaPipe' };
  }
  return {
    ok: true,
    specId: lm.spec_id,
    poseIndices: lm.pose_indices,
    caraIndices: lm.cara_indices,
    maxFrames: lm.max_cuadros,
    detectionConfidence: extraction.confianza_deteccion,
    landmarksConfidence: extraction.confianza_landmarks,
    task: { path: task.ruta, bytes: task.bytes, sha256: task.sha256 },
  };
}

/**
 * Modo que el extractor del visor debe tener según los flags:
 * 'landmarks' (principal) > 'shadow' > 'off'. Sin capacidad anunciada, 'off'.
 */
export function desiredExtractorMode({ primaryOn, shadowOn, capability }) {
  if (!capability?.ok) return 'off';
  if (primaryOn) return 'landmarks';
  if (shadowOn) return 'shadow';
  return 'off';
}

/**
 * Camino de un tramo: 'jpeg' | 'shadow' | 'landmarks', con la razón cuando se queda en JPEG
 * aunque algún flag pida otra cosa (el respaldo automático es silencioso para la persona).
 *
 * @param {{ primaryOn: boolean, shadowOn: boolean, capability: object|null,
 *           extractorState: string, tramoLandmarks: object|null|undefined }} args
 */
export function chooseRecognitionPath({ primaryOn, shadowOn, capability, extractorState, tramoLandmarks }) {
  if (!primaryOn && !shadowOn) return { path: 'jpeg', reason: null };
  if (!capability?.ok) return { path: 'jpeg', reason: capability?.reason || 'Sin capacidad del servidor' };
  if (extractorState !== 'listo') return { path: 'jpeg', reason: `Extractor ${extractorState || 'sin iniciar'}` };
  if (!tramoLandmarks || tramoLandmarks.estado !== 'ok') {
    return { path: 'jpeg', reason: `Tramo sin landmarks (${tramoLandmarks?.estado || 'ausente'})` };
  }
  return { path: primaryOn ? 'landmarks' : 'shadow', reason: null };
}
