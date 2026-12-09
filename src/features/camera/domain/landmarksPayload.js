// Serialización compacta de landmarks para POST /clasificar_landmarks (JS puro).
//
// Contrato (espejo de ai_module/inferencia/landmarks.py; el fixture compartido
// ai_module/tests/fixtures/landmarks_payload.json lo verifica en ambos lados):
//
//   manos            (N, 2, 21, 3) float32 little-endian · [izquierda, derecha]
//   pose             (N, P, 3)     float32 LE · los índices `poseIndices` del servidor
//   cara             (N, C, 3)     float32 LE · los índices `caraIndices` del servidor
//   presencia_*      uint8 (0 | 1)
//
// CONVENCIÓN DE MANOS: «izquierda» y «derecha» son los campos `leftHandLandmarks` y
// `rightHandLandmarks` del HolisticLandmarker, calculados sobre los píxeles SIN espejar
// (los mismos que hoy se codifican en JPEG), igual que `left_hand_landmarks` /
// `right_hand_landmarks` en el servidor (preprocessing/extraction.py). No se
// reinterpretan ni se intercambian en ningún punto del camino.
//
// Un cuadro es { izq, der, pose, cara }: arreglos planos [x, y, z, x, y, z…] o null si esa
// parte no se detectó.

import { PAYLOAD_VERSION } from './extractionConfig';

const HAND_VALUES = 21 * 3;
const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

/** Uint8Array → base64 (sin depender de btoa, que Hermes no garantiza). */
export function bytesToBase64(bytes) {
  let out = '';
  const full = bytes.length - (bytes.length % 3);
  for (let i = 0; i < full; i += 3) {
    const n = (bytes[i] << 16) | (bytes[i + 1] << 8) | bytes[i + 2];
    out += ALPHABET[(n >> 18) & 63] + ALPHABET[(n >> 12) & 63] + ALPHABET[(n >> 6) & 63] + ALPHABET[n & 63];
  }
  const rest = bytes.length - full;
  if (rest === 1) {
    const n = bytes[full] << 16;
    out += `${ALPHABET[(n >> 18) & 63]}${ALPHABET[(n >> 12) & 63]}==`;
  } else if (rest === 2) {
    const n = (bytes[full] << 16) | (bytes[full + 1] << 8);
    out += `${ALPHABET[(n >> 18) & 63]}${ALPHABET[(n >> 12) & 63]}${ALPHABET[(n >> 6) & 63]}=`;
  }
  return out;
}

/** Plan de la secuencia: arma los tres flujos de float32 LE y los tres de presencia. */
function packFloats(frames, key, valuesPerFrame, slots = 1) {
  const buffer = new ArrayBuffer(frames.length * slots * valuesPerFrame * 4);
  const view = new DataView(buffer);
  const present = new Uint8Array(frames.length * slots);
  frames.forEach((frame, t) => {
    const parts = slots === 1 ? [frame[key]] : key.map((k) => frame[k]);
    parts.forEach((values, slot) => {
      if (values == null) return;
      if (values.length !== valuesPerFrame) {
        throw new Error(`cuadro ${t}: «${slots === 1 ? key : key[slot]}» trae ${values.length} valores y se esperaban ${valuesPerFrame}`);
      }
      const base = (t * slots + slot) * valuesPerFrame * 4;
      for (let i = 0; i < valuesPerFrame; i += 1) {
        const value = values[i];
        if (!Number.isFinite(value)) throw new Error(`cuadro ${t}: valor no finito en «${slots === 1 ? key : key[slot]}»`);
        view.setFloat32(base + i * 4, value, true);
      }
      present[t * slots + slot] = 1;
    });
  });
  return { data: bytesToBase64(new Uint8Array(buffer)), presence: bytesToBase64(present) };
}

/**
 * Cuerpo de POST /clasificar_landmarks. Lanza Error (en español) si algo no calza con el
 * perfil que anunció el servidor: el llamador cae al camino JPEG.
 *
 * @param {{ frames: Array<{izq, der, pose, cara}>, fps: number,
 *           perfil: { specId: string, poseIndices: number[], caraIndices: number[] } }} args
 */
export function buildLandmarksPayload({ frames, fps, perfil }) {
  if (!Array.isArray(frames) || frames.length === 0) throw new Error('El tramo no trae cuadros con landmarks');
  if (!(fps > 0 && fps <= 60)) throw new Error(`fps fuera de rango: ${fps}`);
  const manos = packFloats(frames, ['izq', 'der'], HAND_VALUES, 2);
  const pose = packFloats(frames, 'pose', perfil.poseIndices.length * 3);
  const cara = packFloats(frames, 'cara', perfil.caraIndices.length * 3);
  return {
    version: PAYLOAD_VERSION,
    spec_id: perfil.specId,
    n_frames: frames.length,
    fps,
    manos: manos.data,
    presencia_manos: manos.presence,
    pose: pose.data,
    presencia_pose: pose.presence,
    cara: cara.data,
    presencia_cara: cara.presence,
  };
}

/** Bytes del cuerpo JSON (todo es ASCII). */
export function payloadBytes(payload) {
  return JSON.stringify(payload).length;
}

/** Bytes del cuerpo JSON del camino JPEG ({ frames, fps }), sin volver a serializar ~2 MB. */
export function jpegBodyBytes(frames, fps) {
  const framesBytes = frames.reduce((sum, frame) => sum + frame.length + 3, 0); // comillas y coma
  return framesBytes + String(fps).length + 20; // {"frames":[],"fps":}
}
