// Constantes de la extracción de landmarks en el celular (JS puro).
//
// Dos feature flags remotos (ver docs/08 y docs/12):
//   camera.onDeviceLandmarksShadow  modo sombra: el resultado visible sigue siendo el del
//                                   camino JPEG; en paralelo se extraen landmarks en el
//                                   celular y se llama a /clasificar_landmarks para comparar.
//   camera.onDeviceLandmarks        camino principal, con respaldo automático al JPEG.
// Si ambos están activos gana `onDeviceLandmarks` (no hay sombra).

export const FLAG_SHADOW = 'camera.onDeviceLandmarksShadow';
export const FLAG_PRIMARY = 'camera.onDeviceLandmarks';

// Versión de @mediapipe/tasks-vision: la MISMA que `mediapipe` de ai_module/requirements*.txt
// (0.10.35), para que el grafo de Holistic sea el mismo en el celular y en el servidor.
export const TASKS_VISION_VERSION = '0.10.35';
export const TASKS_VISION_BASE_URL = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${TASKS_VISION_VERSION}`;

// Versión del contrato de /clasificar_landmarks que habla esta app (inferencia/landmarks.py).
export const PAYLOAD_VERSION = 1;

// Presupuesto de la extracción en el celular. Si se pasa, el extractor se apaga solo y el
// reconocimiento sigue por JPEG: la cámara actual manda sobre la prueba.
export const EXTRACTION_BUDGET = Object.freeze({
  windowSize: 8, // cuadros recientes sobre los que se mide la mediana
  medianFrameMs: 160, // mediana de ms por cuadro que ya no deja respirar a la vista previa
  maxSingleFrameMs: 700, // un solo cuadro así de lento es un congelamiento
});

// Tiempos máximos de cada llamada al servidor.
export const TIMEOUTS_MS = Object.freeze({
  capability: 4000,
  landmarks: 5000,
  jpeg: 10000,
  jpegFromWebView: 3000,
});

// Mínimo de cuadros con landmarks para mandar un tramo (igual que CAPTURA.minCuadros del visor).
export const MIN_LANDMARK_FRAMES = 8;

// Registro local del modo sombra.
export const SHADOW_LOG_AREA = 'extraccionSombra';
export const SHADOW_LOG_VERSION = 'v1';
export const SHADOW_LOG_MAX = 200;

// Criterios de go/no-go de la prueba (docs/12).
export const CRITERIA = Object.freeze({
  minAttempts: 30, // intentos comparables antes de dar un veredicto
  top1Agreement: 0.9, // coincidencia top-1 mínima entre ambos caminos
  frameMsP95: 100, // p95 de ms por cuadro en el celular
  frameMsMax: 500, // ningún cuadro por encima de esto (congelamiento)
});
