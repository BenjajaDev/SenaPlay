import { EXTRACTOR_SCRIPT } from '../landmarkExtractorScript';
import { HAND_HTML } from '../handTrackingHtml';

// El script corre en el WebView; aquí se evalúa con un `window` falso para probar sus partes
// puras (el HolisticLandmarker real se prueba en un navegador, ver docs/12).
function cargarScript({ perf = { now: () => 0 } } = {}) {
  const mensajes = [];
  const fakeWindow = { ReactNativeWebView: { postMessage: (s) => mensajes.push(JSON.parse(s)) } };
  // eslint-disable-next-line no-new-func
  new Function('window', 'document', 'performance', 'fetch', EXTRACTOR_SCRIPT)(fakeWindow, {}, perf, () => {});
  return { window: fakeWindow, ext: fakeWindow.__ext, puro: fakeWindow.__extPuro, mensajes };
}

const punto = (x, y, z = 0) => ({ x, y, z, visibility: 1 });
const lista = (n, base = 0) => Array.from({ length: n }, (_, i) => punto(base + i / 1000, 0.5, -0.1));

describe('script del extractor', () => {
  test('se analiza sin errores y no contiene secuencias que romperían el template literal', () => {
    expect(() => cargarScript()).not.toThrow();
    expect(EXTRACTOR_SCRIPT).not.toContain('`');
    expect(EXTRACTOR_SCRIPT).not.toContain('${');
    expect(EXTRACTOR_SCRIPT).not.toContain('</script');
  });

  test('queda inyectado en su propio <script>, antes del visor, con el extractor apagado', () => {
    const extractor = HAND_HTML.indexOf('window.__ext = EXT');
    const visor = HAND_HTML.indexOf('// ── 1. Canvas de overlay 2D');
    expect(extractor).toBeGreaterThan(0);
    expect(extractor).toBeLessThan(visor);
    expect(HAND_HTML.slice(extractor, visor)).toContain('</script>');
    const { ext } = cargarScript();
    expect(ext.modo).toBe('off');
    expect(ext.estado).toBe('off');
  });

  test('el visor llama al extractor solo dentro de try/catch y con la misma imagen que el JPEG', () => {
    expect(HAND_HTML).toMatch(/toDataURL\('image\/jpeg', CAPTURA.calidad\)[\s\S]{0,260}__ext\.alCapturar\(ahora, CANVAS_CAPTURA\)/);
    expect(HAND_HTML).toMatch(/try \{ if \(window\.__ext\) window\.__ext\.alCapturar/);
    expect(HAND_HTML).toMatch(/try \{ if \(window\.__ext\) msg = window\.__ext\.armarMensaje/);
  });

  describe('extraer: mismas convenciones que el servidor', () => {
    const perfil = { pose_indices: [11, 12, 15], cara_indices: [0, 477] };

    test('izquierda y derecha salen de leftHandLandmarks y rightHandLandmarks, sin intercambiarlas', () => {
      const { puro } = cargarScript();
      const res = {
        leftHandLandmarks: [lista(21, 0.1)],
        rightHandLandmarks: [lista(21, 0.6)],
        poseLandmarks: [lista(33, 0.3)],
        faceLandmarks: [lista(478, 0.2)],
      };
      const frame = puro.extraer(res, perfil);
      expect(frame.izq).toHaveLength(63);
      expect(frame.der).toHaveLength(63);
      expect(frame.izq[0]).toBeCloseTo(0.1, 5);
      expect(frame.der[0]).toBeCloseTo(0.6, 5);
    });

    test('pose y cara se recortan a los índices del servidor, en ese orden', () => {
      const { puro } = cargarScript();
      const res = { poseLandmarks: [lista(33, 0)], faceLandmarks: [lista(478, 0)], leftHandLandmarks: [], rightHandLandmarks: [] };
      const frame = puro.extraer(res, perfil);
      expect(frame.pose).toHaveLength(9);
      expect(frame.pose[0]).toBeCloseTo(0.011, 5); // punto 11
      expect(frame.pose[3]).toBeCloseTo(0.012, 5); // punto 12
      expect(frame.pose[6]).toBeCloseTo(0.015, 5); // punto 15
      expect(frame.cara).toHaveLength(6);
      expect(frame.cara[0]).toBeCloseTo(0, 5);
      expect(frame.cara[3]).toBeCloseTo(0.477, 5);
      expect(frame.izq).toBeNull();
      expect(frame.der).toBeNull();
    });

    test('las partes que no se detectaron (o vienen incompletas) quedan en null', () => {
      const { puro } = cargarScript();
      const res = {
        leftHandLandmarks: [lista(5)], // incompleta
        rightHandLandmarks: [],
        poseLandmarks: [lista(10)], // sin el punto 15
        faceLandmarks: undefined,
      };
      expect(puro.extraer(res, perfil)).toEqual({ izq: null, der: null, pose: null, cara: null });
    });

    test('los valores se redondean a 5 decimales', () => {
      const { puro } = cargarScript();
      expect(puro.redondear(0.123456789)).toBe(0.12346);
      expect(puro.redondear(-0.000004)).toBe(-0);
    });
  });

  test('mediana y fps efectivo', () => {
    const { puro } = cargarScript();
    expect(puro.mediana([])).toBe(0);
    expect(puro.mediana([5, 1, 3])).toBe(3);
    expect(puro.mediana([4, 1, 3, 2])).toBe(2.5);
    expect(puro.fpsEfectivo([0, 67, 134, 201])).toBeCloseTo(14.9, 1);
    expect(puro.fpsEfectivo([0])).toBe(15);
    expect(puro.fpsEfectivo([0, 5000, 10000])).toBe(1); // nunca bajo 1
  });

  describe('mensaje del tramo', () => {
    function conCuadros(modo, estado = 'listo') {
      const { ext, mensajes, window } = cargarScript();
      ext.modo = modo;
      ext.estado = estado;
      ext.cfg = { perfil: { pose_indices: [11], cara_indices: [0] } };
      const frame = { izq: null, der: new Array(63).fill(0.5), pose: [0, 0, 0], cara: [0, 0, 0] };
      ext.frames = [
        { t: 100, f: frame, ms: 30, salto: false },
        { t: 167, f: null, ms: 0, salto: true },
        { t: 234, f: frame, ms: 40, salto: false },
        { t: 9999, f: frame, ms: 40, salto: false }, // fuera del tramo
      ];
      return { ext, mensajes, window };
    }

    test('con el extractor apagado es el mensaje de siempre', () => {
      const { ext } = cargarScript();
      const msg = ext.armarMensaje(0, 1000, ['a', 'b'], 15, 'J');
      expect(msg).toEqual({ tipo: 'tramo-movimiento', id: 't1', frames: ['a', 'b'], fps: 15, heuristica: 'J' });
      expect(msg.landmarks).toBeUndefined();
    });

    test('en sombra lleva los JPEG y los landmarks de los mismos instantes', () => {
      const { ext } = conCuadros('shadow');
      const msg = ext.armarMensaje(0, 1000, ['a', 'b'], 15, 'J');
      expect(msg.frames).toEqual(['a', 'b']);
      expect(msg.landmarks).toMatchObject({ estado: 'ok', saltados: 1, jpegFrames: 2 });
      expect(msg.landmarks.frames).toHaveLength(2);
      expect(msg.landmarks.ms).toEqual([30, 40]);
    });

    test('en principal los JPEG se guardan en el visor y solo viajan si RN los pide', () => {
      const { ext, mensajes, window } = conCuadros('landmarks');
      const msg = ext.armarMensaje(0, 1000, ['a', 'b'], 15, 'J');
      expect(msg.frames).toBeNull();
      window.enviarTramoJpeg(msg.id);
      window.enviarTramoJpeg('t99');
      expect(mensajes).toEqual([
        { tipo: 'tramo-jpeg', id: msg.id, frames: ['a', 'b'] },
        { tipo: 'tramo-jpeg', id: 't99', frames: null },
      ]);
    });

    test('en principal, si el extractor no sirve, los JPEG viajan igual (respaldo inmediato)', () => {
      const { ext } = conCuadros('landmarks', 'presupuesto');
      const msg = ext.armarMensaje(0, 1000, ['a', 'b'], 15, 'J');
      expect(msg.frames).toEqual(['a', 'b']);
      expect(msg.landmarks.estado).toBe('presupuesto');
    });

    test('un tramo sin cuadros extraídos se marca sin-datos', () => {
      const { ext } = conCuadros('shadow');
      const msg = ext.armarMensaje(50000, 60000, ['a'], 15, null);
      expect(msg.landmarks.estado).toBe('sin-datos');
      expect(msg.landmarks.frames).toEqual([]);
    });

    test('solo se guardan los últimos 3 tramos pendientes', () => {
      const { ext } = conCuadros('landmarks');
      const ids = [1, 2, 3, 4].map(() => ext.armarMensaje(0, 1000, ['x'], 15, null).id);
      expect(Object.keys(ext.pendientes)).toEqual(ids.slice(1));
    });
  });

  test('configurarExtractor con modo off lo apaga y avisa', () => {
    const { window, mensajes } = cargarScript();
    window.configurarExtractor({ modo: 'off' });
    expect(mensajes).toEqual([{ tipo: 'extractor-estado', estado: 'off', modo: 'off' }]);
  });

  test('alCapturar sin extractor listo no hace nada ni lanza', () => {
    const { ext } = cargarScript();
    expect(() => ext.alCapturar(1, {})).not.toThrow();
    expect(ext.frames).toEqual([]);
  });

  describe('presupuesto de tiempo', () => {
    function extractorListo(msPorLlamada, presupuesto) {
      let reloj = 0;
      const perf = { now: () => { reloj += msPorLlamada; return reloj; } };
      const { ext, mensajes } = cargarScript({ perf });
      const lm = { detectForVideo: jest.fn(() => ({})), close: jest.fn() };
      ext.estado = 'listo';
      ext.lm = lm;
      ext.cfg = { perfil: { pose_indices: [11], cara_indices: [0] }, presupuesto };
      return { ext, lm, mensajes };
    }

    test('un cuadro lentísimo apaga el extractor y avisa', () => {
      const { ext, lm, mensajes } = extractorListo(800, { ventana: 8, medianaMs: 160, unicoMs: 700 });
      ext.alCapturar(1000, {});
      expect(ext.estado).toBe('presupuesto');
      expect(lm.close).toHaveBeenCalled();
      expect(mensajes.at(-1)).toMatchObject({ tipo: 'extractor-estado', estado: 'presupuesto' });
      expect(mensajes.at(-1).mensaje).toMatch(/800 ms/);
      ext.alCapturar(1100, {}); // ya apagado: no vuelve a llamar a MediaPipe
      expect(lm.detectForVideo).toHaveBeenCalledTimes(1);
    });

    test('la mediana alta sostenida también lo apaga', () => {
      const { ext } = extractorListo(200, { ventana: 3, medianaMs: 160, unicoMs: 700 });
      for (let i = 0; i < 3 && ext.estado === 'listo'; i += 1) {
        ext.saltar = 0;
        ext.alCapturar(1000 + i * 100, {});
      }
      expect(ext.estado).toBe('presupuesto');
    });

    test('un ritmo sano no lo toca y los timestamps crecen de a 67 ms', () => {
      const { ext, lm } = extractorListo(20, { ventana: 8, medianaMs: 160, unicoMs: 700 });
      for (let i = 0; i < 5; i += 1) ext.alCapturar(1000 + i * 67, {});
      expect(ext.estado).toBe('listo');
      expect(lm.detectForVideo.mock.calls.map((c) => c[1])).toEqual([0, 67, 134, 201, 268]);
    });

    test('si MediaPipe lanza, el extractor pasa a error sin propagar la excepción', () => {
      const { ext, lm, mensajes } = extractorListo(20, {});
      lm.detectForVideo.mockImplementation(() => { throw new Error('wasm aborted'); });
      expect(() => ext.alCapturar(1, {})).not.toThrow();
      expect(ext.estado).toBe('error');
      expect(mensajes.at(-1).mensaje).toMatch(/wasm aborted/);
    });
  });
});
