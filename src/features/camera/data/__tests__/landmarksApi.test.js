import { createRecognitionApi } from '../landmarksApi';
import { createShadowLogRepository } from '../shadowLogRepository';

const json = (status, body) => ({ ok: status >= 200 && status < 300, status, json: async () => body });

describe('createRecognitionApi', () => {
  test('classifyLandmarks: POST con el cuerpo y respuesta validada', async () => {
    const fetchFn = jest.fn(async () => json(200, { 'seña': 'Dolor', confianza: 0.9, es_seña: true }));
    const api = createRecognitionApi({ baseUrl: 'https://x.hf.space', fetchFn });
    await expect(api.classifyLandmarks({ version: 1 })).resolves.toMatchObject({ 'seña': 'Dolor' });
    expect(fetchFn).toHaveBeenCalledWith(
      'https://x.hf.space/clasificar_landmarks',
      expect.objectContaining({ method: 'POST', body: JSON.stringify({ version: 1 }) }),
    );
  });

  test('classifyJpeg: mismo contrato de siempre ({ frames, fps } a /clasificar_frames)', async () => {
    const fetchFn = jest.fn(async () => json(200, { 'seña': 'Mi', confianza: 0.7, es_seña: false }));
    const api = createRecognitionApi({ baseUrl: 'http://192.168.1.7:8000', fetchFn });
    await api.classifyJpeg(['a', 'b'], 15);
    const [url, init] = fetchFn.mock.calls[0];
    expect(url).toBe('http://192.168.1.7:8000/clasificar_frames');
    expect(JSON.parse(init.body)).toEqual({ frames: ['a', 'b'], fps: 15 });
    expect(init.headers).toEqual({ 'Content-Type': 'application/json' });
  });

  test('un HTTP de error incluye el detalle del servidor', async () => {
    const fetchFn = jest.fn(async () => json(422, { detail: 'La «pose» no es base64 válido' }));
    const api = createRecognitionApi({ baseUrl: 'https://x', fetchFn });
    await expect(api.classifyLandmarks({})).rejects.toThrow('HTTP 422: La «pose» no es base64 válido');
  });

  test.each([[{}], [null], [{ 'seña': 'A' }], [{ 'seña': 1, confianza: 1, es_seña: true }]])('respuesta rara %j', async (cuerpo) => {
    const api = createRecognitionApi({ baseUrl: 'https://x', fetchFn: async () => json(200, cuerpo) });
    await expect(api.classifyLandmarks({})).rejects.toThrow('Respuesta inesperada');
  });

  test('un timeout se informa en español', async () => {
    jest.useFakeTimers();
    try {
      const fetchFn = jest.fn(
        (_url, { signal }) =>
          new Promise((_resolve, reject) => {
            signal.addEventListener('abort', () => reject(Object.assign(new Error('abort'), { name: 'AbortError' })));
          }),
      );
      const api = createRecognitionApi({ baseUrl: 'https://x', fetchFn });
      const pending = api.classifyLandmarks({});
      const expectation = expect(pending).rejects.toThrow('Sin respuesta en 5 s');
      jest.advanceTimersByTime(5000);
      await expectation;
    } finally {
      jest.useRealTimers();
    }
  });

  test('fetchCapability: nunca lanza', async () => {
    const mal = createRecognitionApi({ baseUrl: 'https://x', fetchFn: async () => { throw new Error('sin red'); } });
    await expect(mal.fetchCapability()).resolves.toEqual({ ok: false, reason: 'sin red' });
    const http = createRecognitionApi({ baseUrl: 'https://x', fetchFn: async () => json(503, {}) });
    await expect(http.fetchCapability()).resolves.toEqual({ ok: false, reason: 'HTTP 503' });
    const viejo = createRecognitionApi({ baseUrl: 'https://x', fetchFn: async () => json(200, { app: 'x' }) });
    await expect(viejo.fetchCapability()).resolves.toMatchObject({ ok: false });
  });
});

describe('createShadowLogRepository', () => {
  const memoria = () => {
    const datos = new Map();
    return {
      datos,
      get: async (k, fallback) => (datos.has(k) ? datos.get(k) : fallback),
      set: async (k, v) => { datos.set(k, JSON.parse(JSON.stringify(v))); return true; },
      remove: async (k) => { datos.delete(k); },
    };
  };

  test('usa la clave senaplay.extraccionSombra.v1', () => {
    expect(createShadowLogRepository({ storage: memoria() }).key).toBe('senaplay.extraccionSombra.v1');
  });

  test('agrega, lee y borra', async () => {
    const repo = createShadowLogRepository({ storage: memoria() });
    await repo.append({ id: 1 });
    await repo.append({ id: 2 });
    expect(await repo.load()).toEqual([{ id: 1 }, { id: 2 }]);
    await repo.clear();
    expect(await repo.load()).toEqual([]);
  });

  test('conserva solo los últimos `max`', async () => {
    const repo = createShadowLogRepository({ storage: memoria(), max: 3 });
    for (let i = 0; i < 5; i += 1) await repo.append({ id: i });
    expect((await repo.load()).map((r) => r.id)).toEqual([2, 3, 4]);
  });

  test('escrituras simultáneas no se pisan', async () => {
    const repo = createShadowLogRepository({ storage: memoria() });
    await Promise.all(Array.from({ length: 20 }, (_, id) => repo.append({ id })));
    expect(await repo.load()).toHaveLength(20);
  });

  test('un dato corrupto se trata como registro vacío', async () => {
    const storage = memoria();
    storage.datos.set('senaplay.extraccionSombra.v1', 'basura');
    const repo = createShadowLogRepository({ storage });
    expect(await repo.load()).toEqual([]);
    await repo.append({ id: 1 });
    expect(await repo.load()).toEqual([{ id: 1 }]);
  });
});
