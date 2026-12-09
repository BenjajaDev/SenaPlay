# 12. Extracción de landmarks en el celular

Hoy la cámara captura cuadros JPEG dentro del `WebView` y los sube al servidor (`POST /clasificar_frames`), que corre MediaPipe y el modelo. Esta función mueve la parte de MediaPipe al celular: el visor extrae los landmarks y sube solo números (`POST /clasificar_landmarks`). El modelo y el resultado son los mismos; cambia qué viaja y dónde se calcula.

**Estado: en prueba, apagada por defecto.** Con los dos flags apagados la cámara se comporta exactamente como antes: la app ni consulta la capacidad del servidor ni configura el extractor.

## 12.1 Cómo funciona

1. El servidor anuncia `landmarks` en `GET /` (versión del protocolo, `spec_id`, índices de pose y cara, límites y huella del modelo `.task`).
2. El visor carga `@mediapipe/tasks-vision` **0.10.35** (la misma versión que `mediapipe` en el servidor) y el mismo `holistic_landmarker.task`, servido por `GET /modelos/holistic_landmarker.task`. Verifica su sha256 con `crypto.subtle`; si no coincide, el extractor queda en `error` y no se usa.
3. Por cada cuadro capturado extrae landmarks en el mismo canvas del JPEG. Al cerrarse un tramo de movimiento arma un payload compacto (base64 de float32 little-endian, solo el subconjunto de cara y pose que usa el modelo).
4. Según los flags, la app envía a `/clasificar_landmarks`, a `/clasificar_frames` o a ambos.

### Modos

| Flag | Modo | Qué hace |
|---|---|---|
| `camera.onDeviceLandmarksShadow` | Sombra | El JPEG responde como siempre (es lo que ve la persona). Los landmarks viajan después y solo se **registran** para comparar. Costo: más CPU en el celular y más datos. |
| `camera.onDeviceLandmarks` | Principal | Responde el camino de landmarks. Si falla (extractor no listo, servidor sin la capacidad, error, tiempo agotado) la app pide los JPEG al visor y usa el camino actual. |

Si ambos están activos **gana el principal**. Los dos flags son booleanos, por defecto `false`, y se cambian desde el panel `/admin/flags` (llegan en tiempo real, sin publicar una versión). La migración `20261209000100_landmarks_flags.sql` los crea apagados; está en el repositorio pero **no se ha aplicado** a ningún proyecto remoto.

### Presupuesto y protecciones

- Si la mediana de 8 cuadros supera 160 ms, o un solo cuadro 700 ms, el extractor pasa a `presupuesto`, cierra el landmarker y se deja de usar (en principal, respalda al JPEG). Tras un cuadro lento se saltan hasta 3 ticks.
- Cualquier excepción del extractor se atrapa: no puede romper la captura ni el envío del tramo actual.
- Las respuestas de landmarks y JPEG tienen timeouts propios; el respaldo al JPEG espera como máximo 3 s los cuadros del visor.

## 12.2 Convenciones que no deben cambiar

Si alguna se rompe, los landmarks dejan de coincidir con los del servidor y el modelo clasifica mal sin avisar.

- El extractor usa **el mismo canvas** que el JPEG: ≤ 480 px, píxeles sin espejar (`drawImage` del video). El espejo de la vista previa es solo CSS.
- Manos: `izq` = `leftHandLandmarks[0]` y `der` = `rightHandLandmarks[0]`, sin intercambiar.
- Timestamps sintéticos de 67 ms por cuadro (`round(1000/15)`), como en el servidor.
- Opciones del landmarker iguales a `crear_detector` del servidor: modo VIDEO, `minFace/PoseDetectionConfidence` = confianza de detección, `minFace/PosePresenceConfidence` y `minHandLandmarksConfidence` = confianza de landmarks, sin blendshapes ni máscaras, delegate CPU. Los valores vienen del anuncio del servidor.
- El script del extractor vive en un template literal (`landmarkExtractorScript.js`): Hermes no soporta `Function.toString`, así que no puede contener backticks, `${` ni `</script`. Un test lo verifica.
- Payload: rangos xy ∈ [-3, 4], z ∈ [-5, 5], presencias 0 o 1, a lo más 120 cuadros, fps ∈ (0, 60]. El `spec_id` cambia si el modelo se reentrena con otros índices; si no coincide, el servidor responde 422 y la app respalda al JPEG.
- Payload compartido: el fixture `ai_module/tests/fixtures/landmarks_payload.json` lo usan pytest y jest para asegurar que ambos lados codifican igual.

## 12.3 Peso de los datos

Medido con 45 cuadros y el perfil v1 (17 puntos de pose y 116 de cara):

| | Bytes por clip |
|---|---|
| Landmarks (JSON, base64 float32) | 126 412 B (~126 KB; ~2 100 B por cuadro en crudo) |
| JPEG (base64, 480 px, calidad 0.7) | ~0.7 MB como cota inferior con imágenes del repositorio (mediana 15.7 KB por cuadro, entre 5 y 30 KB). Con webcam real se estima 1.2 a 1.8 MB |

Es decir, unas 6 a 14 veces menos datos subidos. La cifra de webcam es una estimación: el panel registra los bytes reales de cada intento en modo sombra.

## 12.4 Prueba de la mañana, paso a paso

Objetivo: decidir con datos reales si se deja `camera.onDeviceLandmarks` activo en la feria.

### Antes (desde el equipo de desarrollo)

1. **Publicar el servidor en el Space de pruebas** (no toca producción). En GitHub: *Actions → Desplegar IA → Run workflow*, con `destino = pruebas`. Se publica en `senaplay-ia-pruebas`, mismo dueño que producción. Detalle en [5.7](05-despliegue.md).
2. Comprobar en `https://<usuario-de-hf>-senaplay-ia-pruebas.hf.space/` que el JSON trae `"landmarks"` con `spec_id` y `modelo_task`, y que `https://<usuario>-senaplay-ia-pruebas.hf.space/modelos/holistic_landmarker.task` responde (~ decenas de MB).
3. **Aplicar la migración** `20261209000100_landmarks_flags.sql` al proyecto de Supabase (decisión humana; no se ha aplicado). Verificar que en `/admin/flags` aparecen los dos flags, apagados.
4. **Compilar la app apuntando al Space de pruebas**: `EXPO_PUBLIC_AI_SERVER_URL=https://<usuario>-senaplay-ia-pruebas.hf.space`. Un build o `expo start` con esa variable; producción queda intacta.
5. Despertar el Space (puede dormir tras 48 h; la primera petición tarda 1 a 3 min) y probar una seña con la cámara normal. Debe funcionar igual que siempre.

### En el celular (9 a 10 AM)

1. Abrir la app con el Space de pruebas. En `/admin/flags` activar **solo** `camera.onDeviceLandmarksShadow`.
2. Abrir *Perfil*: aparece el botón **Diagnóstico de extracción** (solo existe mientras algún flag esté activo). Entrar a la cámara y volver al panel: el servidor debe figurar como "Servidor listo" y el extractor como `listo` (la primera carga del modelo tarda unos segundos).
3. Hacer **al menos 30 intentos** con movimiento real, variando señas, personas y luz (interior con luz de feria, contraluz, manos cerca y lejos de la cámara). Cada intento comparado cuenta; los que no detectan seña por ninguno de los dos caminos se registran igual.
4. Leer el panel (se actualiza solo cada 3 s) y **compartir el resumen** con el botón para guardar el texto.
5. Decidir según 12.5.

### Si es go

1. En `/admin/flags` activar `camera.onDeviceLandmarks` (puede quedar también el de sombra; gana el principal). Apagar el de sombra si se quiere dejar de duplicar el costo.
2. Hacer 5 a 10 intentos más y confirmar en el panel que no aparecen respaldos ni errores.
3. Si se queda en la feria, apuntar el build de la feria al servidor correspondiente (el de pruebas solo si se decide así; si no, publicar a producción con `destino = produccion`).

### Si es no-go o hay dudas

Apagar ambos flags en `/admin/flags`. Llega en tiempo real y la cámara vuelve al camino actual sin reiniciar. No hay nada más que revertir: el JPEG nunca se desactivó. Guardar el resumen compartido para analizar la causa (el panel distingue errores del servidor, del extractor y de presupuesto).

## 12.5 Criterios go/no-go

Se evalúan sobre el registro local (`senaplay.extraccionSombra.v1`, máx. ~200 intentos, por dispositivo).

| Criterio | Meta |
|---|---|
| Intentos comparados | ≥ 30 para dar un veredicto definitivo |
| Coincidencia top-1 con el camino actual | ≥ 90 %, sobre los intentos que el JPEG reconoció como seña (`es_seña`) |
| Latencia total (extraer + subir + responder) | mediana de landmarks **menor** que la del JPEG |
| Errores en el camino de landmarks (red, servidor, extractor, presupuesto) | **0**. Un solo error es no-go de inmediato |
| Congelamientos en el celular | p95 ≤ 100 ms por cuadro y máximo ≤ 500 ms |

Veredictos del panel: `SIN DATOS`, `PENDIENTE (faltan intentos)`, `GO`, `NO-GO`. Cada criterio se muestra con icono y texto (cumple, no cumple, sin datos), no solo con color.

## 12.6 Qué no está verificado

- La convención de manos izquierda y derecha con personas reales. Se verificó pose y cara contra Python (diferencia máxima ~1e-3) y todo el flujo con una cámara falsa, pero no hay imágenes con manos reales en el repositorio. Es lo primero a mirar si la coincidencia es baja solo en señas con una mano.
- Rendimiento en el celular real de la feria (CPU y tiempos por cuadro): lo mide el propio panel.
- El Space de pruebas no se ha publicado ni la migración aplicada desde este trabajo.

## 12.7 Dónde está el código

| Qué | Dónde |
|---|---|
| Caso de uso común, payload y validación | `ai_module/inferencia/clasificar.py`, `ai_module/inferencia/landmarks.py` |
| Endpoint, anuncio y `.task` | `ai_module/server.py` |
| Script del extractor (WebView) | `src/features/camera/presentation/landmarkExtractorScript.js` |
| Elección de camino y respaldo | `src/features/camera/domain/recognitionPath.js`, `data/tramoRecognizer.js`, `presentation/useRecognitionPath.js` |
| Registro y criterios | `src/features/camera/domain/shadowLog.js`, `data/shadowLogRepository.js` |
| Panel de diagnóstico | `src/features/camera/presentation/ExtractionDiagnostics.js` |
| Flags | [08-configuracion-remota.md](08-configuracion-remota.md) |
