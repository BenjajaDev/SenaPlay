// Extractor de landmarks del visor: @mediapipe/tasks-vision HolisticLandmarker en el WebView.
//
// Es el MISMO grafo y el MISMO .task que usa el servidor (preprocessing/extraction.py), con las
// mismas confianzas (se leen de GET / → `landmarks.extraccion`). Se inyecta en HAND_HTML como
// un <script> aparte, ANTES del script principal: si este código fallara al cargar, el visor
// de siempre sigue funcionando (el visor lo llama siempre dentro de try/catch).
//
// CONVENCIONES (aquí suelen estar los bugs):
//  - PÍXELES: el extractor recibe el MISMO canvas (≤ 480 px de ancho) del que se codifica el
//    JPEG del camino actual. Ese canvas sale de `drawImage(VID, …)`: píxeles SIN espejar. El
//    espejo de la vista previa es solo CSS (`scaleX(-1)` sobre el <video>) y no llega acá.
//  - MANOS: `izq` = `leftHandLandmarks[0]`, `der` = `rightHandLandmarks[0]` del resultado, tal
//    cual, igual que `left_hand_landmarks` / `right_hand_landmarks` en el servidor. No se
//    intercambian ni se reinterpretan: es lo que el modelo vio al entrenar.
//  - COORDENADAS: normalizadas de imagen de MediaPipe (x, y en [0,1] del cuadro, z relativa).
//  - TIMESTAMPS: sintéticos y estrictamente crecientes, de 67 ms (= round(1000 / 15), el paso
//    del servidor en /clasificar_frames), independientes del reloj de pared.
//  - PRESUPUESTO: si un cuadro tarda demasiado, o la mediana reciente supera el tope, el
//    extractor se cierra solo (estado 'presupuesto') y el reconocimiento sigue por JPEG.
//
// Mensajes hacia RN (además del 'tramo-movimiento', que arma `armarMensaje`):
//   { tipo:'extractor-estado', estado:'off'|'cargando'|'listo'|'error'|'presupuesto', mensaje?, msCarga?, shaVerificado? }
//   { tipo:'tramo-jpeg', id, frames }   ← respuesta a enviarTramoJpeg(id)
//
// Evitar backticks y la secuencia dólar-llave dentro del script: vive en un template literal.

export const EXTRACTOR_SCRIPT = `
(function () {
  'use strict';

  var PASO_MS = 67;
  var VENTANA_MS = 4500;
  var MAX_PENDIENTES = 3;

  var EXT = {
    modo: 'off', estado: 'off', lm: null, cfg: null, claveCarga: null, cargaId: 0,
    ts: 0, frames: [], saltar: 0, recientes: [], seq: 0, pendientes: {}, pendientesOrden: [],
    incluirJpeg: true, msCarga: 0, shaVerificado: null, ultimoMensaje: ''
  };
  window.__ext = EXT;

  // ── Utilidades puras (también las prueba Jest) ──────────────────────────────
  function redondear(v) { return Math.round(v * 100000) / 100000; }

  function mediana(valores) {
    if (!valores.length) return 0;
    var s = valores.slice().sort(function (a, b) { return a - b; });
    var m = s.length >> 1;
    return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
  }

  // Aplana los puntos de 'lista' en [x, y, z, …]; con 'indices' solo esos puntos, en ese orden.
  // null si la parte no se detectó o no trae los puntos necesarios.
  function aplanar(lista, indices, minimo) {
    if (!lista || !lista.length || lista.length < minimo) return null;
    var out = [];
    var n = indices ? indices.length : minimo;
    for (var i = 0; i < n; i++) {
      var p = lista[indices ? indices[i] : i];
      if (!p) return null;
      out.push(redondear(p.x), redondear(p.y), redondear(p.z || 0));
    }
    return out;
  }

  function maximoIndice(indices) {
    var m = 0;
    for (var i = 0; i < indices.length; i++) if (indices[i] > m) m = indices[i];
    return m + 1;
  }

  // Resultado del HolisticLandmarker → { izq, der, pose, cara }, como en extraction.detectar_frame.
  function extraer(res, perfil) {
    var primero = function (grupo) { return grupo && grupo.length ? grupo[0] : null; };
    return {
      izq: aplanar(primero(res.leftHandLandmarks), null, 21),
      der: aplanar(primero(res.rightHandLandmarks), null, 21),
      pose: aplanar(primero(res.poseLandmarks), perfil.pose_indices, maximoIndice(perfil.pose_indices)),
      cara: aplanar(primero(res.faceLandmarks), perfil.cara_indices, maximoIndice(perfil.cara_indices))
    };
  }

  function fpsEfectivo(tiempos) {
    if (tiempos.length < 2) return 15;
    var span = (tiempos[tiempos.length - 1] - tiempos[0]) / 1000;
    if (!(span > 0)) return 15;
    var fps = Math.round(((tiempos.length - 1) / span) * 10) / 10;
    return Math.min(60, Math.max(1, fps));
  }

  window.__extPuro = { redondear: redondear, mediana: mediana, aplanar: aplanar, extraer: extraer, fpsEfectivo: fpsEfectivo };

  // ── Mensajería ──────────────────────────────────────────────────────────────
  function enviar(obj) {
    try {
      if (window.ReactNativeWebView) window.ReactNativeWebView.postMessage(JSON.stringify(obj));
    } catch (e) { /* el visor sigue sin el extractor */ }
  }

  function estado(nuevo, mensaje) {
    EXT.estado = nuevo;
    EXT.ultimoMensaje = mensaje ? String(mensaje).slice(0, 200) : '';
    var o = { tipo: 'extractor-estado', estado: nuevo, modo: EXT.modo };
    if (EXT.ultimoMensaje) o.mensaje = EXT.ultimoMensaje;
    if (EXT.msCarga) o.msCarga = EXT.msCarga;
    if (EXT.shaVerificado !== null) o.shaVerificado = EXT.shaVerificado;
    enviar(o);
  }

  function liberar() {
    EXT.cargaId++;
    if (EXT.lm) { try { EXT.lm.close(); } catch (e) { /* ya cerrado */ } }
    EXT.lm = null;
    EXT.claveCarga = null;
    EXT.frames = [];
    EXT.recientes = [];
    EXT.saltar = 0;
    EXT.msCarga = 0;
    EXT.shaVerificado = null;
  }

  // ── Carga ───────────────────────────────────────────────────────────────────
  function hex(buffer) {
    var bytes = new Uint8Array(buffer);
    var s = '';
    for (var i = 0; i < bytes.length; i++) s += (bytes[i] < 16 ? '0' : '') + bytes[i].toString(16);
    return s;
  }

  async function descargarModelo(task, cache) {
    var resp = await fetch(task.url, { cache: cache });
    if (!resp.ok) throw new Error('No se pudo descargar el modelo (HTTP ' + resp.status + ')');
    return resp.arrayBuffer();
  }

  // Verifica que sean los MISMOS bytes que sirve el servidor (largo y sha256).
  async function coincide(buffer, task) {
    if (buffer.byteLength !== task.bytes) return false;
    if (window.crypto && window.crypto.subtle) {
      var digest = await window.crypto.subtle.digest('SHA-256', buffer);
      EXT.shaVerificado = hex(digest) === task.sha256;
      return EXT.shaVerificado;
    }
    EXT.shaVerificado = false; // sin crypto.subtle solo se comprobó el largo
    return true;
  }

  async function cargar(cfg, clave) {
    var id = ++EXT.cargaId;
    EXT.claveCarga = clave;
    EXT.cfg = cfg;
    EXT.msCarga = 0;
    estado('cargando');
    var inicio = performance.now();
    try {
      // new Function: si el WebView no soporta import() dinámico, el error cae acá y no
      // rompe el análisis de todo el script.
      var importar = new Function('u', 'return import(u);');
      var mod = await importar(cfg.visionUrl + '/vision_bundle.mjs');
      if (id !== EXT.cargaId) return;
      var fileset = await mod.FilesetResolver.forVisionTasks(cfg.visionUrl + '/wasm');
      if (id !== EXT.cargaId) return;
      var buffer = await descargarModelo(cfg.task, 'default');
      if (!(await coincide(buffer, cfg.task))) {
        buffer = await descargarModelo(cfg.task, 'reload');   // caché vieja tras un redespliegue
        if (!(await coincide(buffer, cfg.task))) throw new Error('El modelo no coincide con el del servidor');
      }
      if (id !== EXT.cargaId) return;
      var det = cfg.confianzas.deteccion;
      var lmk = cfg.confianzas.landmarks;
      // Mismas opciones que preprocessing/extraction.crear_detector (modo VIDEO).
      var lm = await mod.HolisticLandmarker.createFromOptions(fileset, {
        baseOptions: { modelAssetBuffer: new Uint8Array(buffer), delegate: 'CPU' },
        runningMode: 'VIDEO',
        minFaceDetectionConfidence: det,
        minFacePresenceConfidence: lmk,
        minPoseDetectionConfidence: det,
        minPosePresenceConfidence: lmk,
        minHandLandmarksConfidence: lmk,
        outputFaceBlendshapes: false,
        outputPoseSegmentationMasks: false
      });
      if (id !== EXT.cargaId) { try { lm.close(); } catch (e) { /* cancelado */ } return; }
      // Calentamiento: el primer cuadro de wasm es lentísimo y no debe contar como congelamiento.
      var vacio = document.createElement('canvas');
      vacio.width = 256; vacio.height = 192;
      for (var k = 0; k < 2; k++) { lm.detectForVideo(vacio, EXT.ts); EXT.ts += PASO_MS; }
      EXT.lm = lm;
      EXT.msCarga = Math.round(performance.now() - inicio);
      estado('listo');
    } catch (e) {
      if (id !== EXT.cargaId) return;
      EXT.lm = null;
      estado('error', (e && e.message) || e);
    }
  }

  // RN → visor: { modo: 'off'|'shadow'|'landmarks', perfil: { pose_indices, cara_indices },
  //               confianzas: { deteccion, landmarks }, visionUrl, task: { url, bytes, sha256 },
  //               presupuesto: { ventana, medianaMs, unicoMs } }
  window.configurarExtractor = function (cfg) {
    try {
      cfg = cfg || {};
      var modo = (cfg.modo === 'shadow' || cfg.modo === 'landmarks') ? cfg.modo : 'off';
      EXT.modo = modo;
      if (modo === 'off') { liberar(); estado('off'); return; }
      EXT.cfg = cfg;
      var clave = JSON.stringify([cfg.task && cfg.task.sha256, cfg.perfil, cfg.visionUrl, cfg.confianzas]);
      if (EXT.claveCarga === clave) { estado(EXT.estado, EXT.ultimoMensaje); return; } // solo cambió el modo
      liberar();
      cargar(cfg, clave);
    } catch (e) {
      estado('error', (e && e.message) || e);
    }
  };

  // ── Extracción por cuadro ───────────────────────────────────────────────────
  function desactivarPorPresupuesto(detalle) {
    if (EXT.lm) { try { EXT.lm.close(); } catch (e) { /* ya cerrado */ } }
    EXT.lm = null;
    EXT.frames = [];
    estado('presupuesto', detalle);
  }

  // El visor lo llama tras cada drawImage de la captura, con el canvas que ya codificó a JPEG.
  EXT.alCapturar = function (ahora, canvas) {
    if (EXT.estado !== 'listo' || !EXT.lm) return;
    try {
      EXT.frames.push({ t: ahora, f: null, ms: 0, salto: true });
      var entrada = EXT.frames[EXT.frames.length - 1];
      while (EXT.frames.length && EXT.frames[0].t < ahora - VENTANA_MS) EXT.frames.shift();
      if (EXT.saltar > 0) { EXT.saltar--; return; }   // se deja respirar a la vista previa
      var inicio = performance.now();
      var res = EXT.lm.detectForVideo(canvas, EXT.ts);
      var ms = performance.now() - inicio;
      EXT.ts += PASO_MS;
      entrada.f = extraer(res, EXT.cfg.perfil);
      entrada.ms = ms;
      entrada.salto = false;

      var p = EXT.cfg.presupuesto || {};
      var ventana = p.ventana || 8;
      EXT.recientes.push(ms);
      if (EXT.recientes.length > ventana) EXT.recientes.shift();
      var med = mediana(EXT.recientes);
      if (ms > (p.unicoMs || 700)) {
        desactivarPorPresupuesto('Un cuadro tardó ' + Math.round(ms) + ' ms');
      } else if (EXT.recientes.length >= ventana && med > (p.medianaMs || 160)) {
        desactivarPorPresupuesto('Mediana de ' + Math.round(med) + ' ms por cuadro');
      } else {
        EXT.saltar = Math.min(3, Math.floor(ms / PASO_MS));
      }
    } catch (e) {
      EXT.lm = null;
      estado('error', 'detectForVideo: ' + ((e && e.message) || e));
    }
  };

  // Cuadros del tramo [desde, hasta]: los mismos instantes que se eligen para los JPEG.
  EXT.paraTramo = function (desde, hasta) {
    var elegidos = EXT.frames.filter(function (c) { return c.t >= desde && c.t <= hasta; });
    var hechos = elegidos.filter(function (c) { return !c.salto && c.f; });
    var info = {
      estado: EXT.estado === 'listo' ? (hechos.length ? 'ok' : 'sin-datos') : EXT.estado,
      frames: hechos.map(function (c) { return c.f; }),
      ms: hechos.map(function (c) { return Math.round(c.ms * 10) / 10; }),
      saltados: elegidos.length - hechos.length,
      fps: fpsEfectivo(hechos.map(function (c) { return c.t; }))
    };
    return info;
  };

  // Mensaje 'tramo-movimiento' (lo publica emitirTramo del visor). Con el extractor apagado es
  // el mensaje de siempre. En modo principal, los JPEG no viajan salvo que RN los pida.
  EXT.armarMensaje = function (desde, hasta, frames, fps, heuristica) {
    var id = 't' + (++EXT.seq);
    var msg = { tipo: 'tramo-movimiento', id: id, frames: frames, fps: fps, heuristica: heuristica };
    if (EXT.modo === 'off') return msg;
    var inicio = performance.now();
    var lm = EXT.paraTramo(desde, hasta);
    lm.jpegFrames = frames.length;
    lm.prepMs = Math.round((performance.now() - inicio) * 10) / 10;
    msg.landmarks = lm;
    if (EXT.modo === 'landmarks' && lm.estado === 'ok') {
      EXT.pendientes[id] = frames;
      EXT.pendientesOrden.push(id);
      while (EXT.pendientesOrden.length > MAX_PENDIENTES) delete EXT.pendientes[EXT.pendientesOrden.shift()];
      msg.frames = null;
    }
    return msg;
  };

  // RN pide los JPEG de un tramo cuando el camino de landmarks falló (respaldo).
  window.enviarTramoJpeg = function (id) {
    enviar({ tipo: 'tramo-jpeg', id: id, frames: EXT.pendientes[id] || null });
  };
})();
`;
