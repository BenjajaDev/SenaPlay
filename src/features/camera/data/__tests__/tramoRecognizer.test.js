import { createTramoRecognizer } from '../tramoRecognizer';

const capability = {
  ok: true,
  specId: 'abc123def456',
  poseIndices: [11, 12],
  caraIndices: [0],
  maxFrames: 120,
  task: { path: '/modelos/x.task', bytes: 1, sha256: 'a'.repeat(64) },
};

const respuesta = (sena = 'Dolor', extra = {}) => ({
  'seña': sena,
  confianza: 0.9,
  es_seña: true,
  motivo: null,
  alternativas: [],
  ...extra,
});

const cuadro = () => ({ izq: null, der: new Array(63).fill(0.5), pose: new Array(6).fill(0.4), cara: new Array(3).fill(0.3) });

const tramo = (extra = {}) => ({
  tipo: 'tramo-movimiento',
  id: 't1',
  fps: 15,
  heuristica: 'J',
  frames: ['data:image/jpeg;base64,AAAA', 'data:image/jpeg;base64,BBBB'],
  landmarks: { estado: 'ok', frames: Array.from({ length: 10 }, cuadro), ms: [40, 50], saltados: 0, fps: 14.5, prepMs: 3 },
  ...extra,
});

function armar({ primaryOn = false, shadowOn = false, extractorState = 'listo', jpeg, landmarks, cap = capability } = {}) {
  let reloj = 1000;
  const api = {
    classifyJpeg: jest.fn(jpeg || (async () => respuesta('Dolor'))),
    classifyLandmarks: jest.fn(landmarks || (async () => respuesta('Dolor'))),
  };
  const registros = [];
  const log = { append: jest.fn(async (r) => registros.push(r)) };
  const requestJpegFrames = jest.fn(async () => ['data:image/jpeg;base64,ZZZZ']);
  const recognizer = createTramoRecognizer({
    api,
    getState: () => ({ primaryOn, shadowOn, capability: cap, extractorState }),
    requestJpegFrames,
    log,
    now: () => (reloj += 10),
  });
  return { recognizer, api, log, registros, requestJpegFrames };
}

const esperarSombra = () => new Promise((resolve) => setImmediate(resolve));

describe('sin flags: el camino de siempre', () => {
  test('manda los cuadros JPEG y no toca landmarks ni el registro', async () => {
    const { recognizer, api, log } = armar();
    await expect(recognizer.classify(tramo())).resolves.toEqual(respuesta('Dolor'));
    expect(api.classifyJpeg).toHaveBeenCalledWith(tramo().frames, 15);
    expect(api.classifyLandmarks).not.toHaveBeenCalled();
    expect(log.append).not.toHaveBeenCalled();
  });

  test('un error del servidor llega a quien llama (para que use la trayectoria)', async () => {
    const { recognizer } = armar({ jpeg: async () => { throw new Error('HTTP 500'); } });
    await expect(recognizer.classify(tramo())).rejects.toThrow('HTTP 500');
  });
});

describe('modo sombra', () => {
  test('devuelve el resultado del JPEG y registra la comparación', async () => {
    const { recognizer, api, registros } = armar({ shadowOn: true, landmarks: async () => respuesta('Dolor', { confianza: 0.85 }) });
    await expect(recognizer.classify(tramo())).resolves.toEqual(respuesta('Dolor'));
    await esperarSombra();
    expect(api.classifyLandmarks).toHaveBeenCalledTimes(1);
    expect(registros).toHaveLength(1);
    expect(registros[0]).toMatchObject({
      tipo: 'sombra',
      top1Match: true,
      jpeg: { ok: true, sena: 'Dolor' },
      lm: { ok: true, sena: 'Dolor' },
      ext: { frames: 10, jpegFrames: null, ms: [40, 50] }, // solo conteos, no los cuadros
    });
    expect(JSON.stringify(registros[0]).length).toBeLessThan(2000);
    expect(registros[0].bytes.lm).toBeGreaterThan(0);
    expect(registros[0].bytes.jpeg).toBeGreaterThan(0);
  });

  test('los landmarks viajan DESPUÉS de que el JPEG respondió', async () => {
    const orden = [];
    const { recognizer } = armar({
      shadowOn: true,
      jpeg: async () => { orden.push('jpeg'); return respuesta(); },
      landmarks: async () => { orden.push('landmarks'); return respuesta(); },
    });
    await recognizer.classify(tramo());
    await esperarSombra();
    expect(orden).toEqual(['jpeg', 'landmarks']);
  });

  test('si los landmarks fallan, la persona no se entera y queda el error registrado', async () => {
    const { recognizer, registros } = armar({ shadowOn: true, landmarks: async () => { throw new Error('HTTP 422: mal'); } });
    await expect(recognizer.classify(tramo())).resolves.toEqual(respuesta('Dolor'));
    await esperarSombra();
    expect(registros[0].lm).toMatchObject({ ok: false, error: 'HTTP 422: mal' });
    expect(registros[0].top1Match).toBeNull();
  });

  test('si falla el almacenamiento del registro tampoco pasa nada', async () => {
    const { recognizer, log } = armar({ shadowOn: true });
    log.append.mockRejectedValue(new Error('disco lleno'));
    await expect(recognizer.classify(tramo())).resolves.toEqual(respuesta('Dolor'));
    await esperarSombra();
  });

  test('si el JPEG falla se propaga igual que antes y la sombra registra el intento', async () => {
    const { recognizer, registros } = armar({ shadowOn: true, jpeg: async () => { throw new Error('HTTP 500'); } });
    await expect(recognizer.classify(tramo())).rejects.toThrow('HTTP 500');
    await esperarSombra();
    expect(registros[0].jpeg).toMatchObject({ ok: false, error: 'HTTP 500' });
  });

  test('un tramo sin landmarks usable cae al JPEG y deja el error del extractor anotado', async () => {
    const { recognizer, api, registros } = armar({ shadowOn: true });
    await recognizer.classify(tramo({ landmarks: { estado: 'sin-datos', frames: [], ms: [] } }));
    expect(api.classifyLandmarks).not.toHaveBeenCalled();
    expect(registros).toHaveLength(1);
    expect(registros[0].lm.ok).toBe(false);
  });

  test('con el extractor todavía cargando no se anota nada', async () => {
    const { recognizer, registros, api } = armar({ shadowOn: true, extractorState: 'cargando' });
    await recognizer.classify(tramo({ landmarks: undefined }));
    expect(api.classifyJpeg).toHaveBeenCalled();
    expect(registros).toHaveLength(0);
  });

  test('un extractor en error se anota y el JPEG sigue', async () => {
    const { recognizer, registros } = armar({ shadowOn: true, extractorState: 'presupuesto' });
    await expect(recognizer.classify(tramo({ landmarks: { estado: 'presupuesto', frames: [] } }))).resolves.toBeTruthy();
    expect(registros[0].lm.error).toMatch(/presupuesto/);
  });
});

describe('modo principal', () => {
  test('usa landmarks y no manda JPEG', async () => {
    const { recognizer, api, registros } = armar({ primaryOn: true, landmarks: async () => respuesta('Mi') });
    await expect(recognizer.classify(tramo({ frames: null }))).resolves.toEqual(respuesta('Mi'));
    expect(api.classifyJpeg).not.toHaveBeenCalled();
    expect(registros[0]).toMatchObject({ tipo: 'principal', respaldo: null, lm: { ok: true } });
  });

  test.each([
    ['el servidor responde 422', async () => { throw new Error('HTTP 422: spec'); }],
    ['no hay respuesta a tiempo', async () => { throw new Error('Sin respuesta en 5 s'); }],
  ])('si %s, respalda al JPEG (los pide al visor) y devuelve ese resultado', async (_caso, landmarks) => {
    const { recognizer, api, requestJpegFrames, registros } = armar({ primaryOn: true, landmarks, jpeg: async () => respuesta('Yo') });
    await expect(recognizer.classify(tramo({ frames: null }))).resolves.toEqual(respuesta('Yo'));
    expect(requestJpegFrames).toHaveBeenCalledWith('t1');
    expect(api.classifyJpeg).toHaveBeenCalledWith(['data:image/jpeg;base64,ZZZZ'], 15);
    expect(registros[0].respaldo).toEqual(expect.any(String));
  });

  test('si el servidor devuelve algo raro la API lo rechaza y se respalda', async () => {
    const { recognizer } = armar({ primaryOn: true, landmarks: async () => { throw new Error('Respuesta inesperada del servidor'); }, jpeg: async () => respuesta('Yo') });
    await expect(recognizer.classify(tramo())).resolves.toEqual(respuesta('Yo'));
  });

  test('con el JPEG que ya trae el tramo no lo vuelve a pedir', async () => {
    const { recognizer, requestJpegFrames } = armar({ primaryOn: true, landmarks: async () => { throw new Error('x'); } });
    await recognizer.classify(tramo());
    expect(requestJpegFrames).not.toHaveBeenCalled();
  });

  test.each([
    ['extractor en error', { extractorState: 'error' }, tramo()],
    ['presupuesto superado', { extractorState: 'presupuesto' }, tramo()],
    ['servidor sin capacidad', { cap: { ok: false, reason: 'no anuncia' } }, tramo()],
    ['tramo con pocos cuadros de landmarks', {}, tramo({ landmarks: { estado: 'ok', frames: [cuadro()], ms: [1] } })],
    ['más cuadros que el máximo', { cap: { ...capability, maxFrames: 5 } }, tramo()],
  ])('respaldo a JPEG: %s', async (_caso, opciones, msg) => {
    const { recognizer, api } = armar({ primaryOn: true, jpeg: async () => respuesta('Yo'), ...opciones });
    await expect(recognizer.classify(msg)).resolves.toEqual(respuesta('Yo'));
    expect(api.classifyLandmarks).not.toHaveBeenCalled();
    expect(api.classifyJpeg).toHaveBeenCalled();
  });

  test('si ni el JPEG de respaldo existe, falla como antes (la app usa la trayectoria)', async () => {
    const { recognizer, requestJpegFrames } = armar({ primaryOn: true, landmarks: async () => { throw new Error('x'); } });
    requestJpegFrames.mockRejectedValue(new Error('El visor ya no tiene los cuadros'));
    await expect(recognizer.classify(tramo({ frames: null }))).rejects.toThrow('El visor');
  });

  test('con ambos flags activos gana el principal: no hay sombra', async () => {
    const { recognizer, api } = armar({ primaryOn: true, shadowOn: true });
    await recognizer.classify(tramo({ frames: null }));
    await esperarSombra();
    expect(api.classifyJpeg).not.toHaveBeenCalled();
    expect(api.classifyLandmarks).toHaveBeenCalledTimes(1);
  });
});
