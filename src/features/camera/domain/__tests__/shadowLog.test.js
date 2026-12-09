import {
  appendRecord,
  buildPrimaryRecord,
  buildShadowRecord,
  formatSummary,
  percentile,
  summarizeResponse,
  summarizeShadowLog,
} from '../shadowLog';

const respuesta = (sena, confianza, extra = {}) => ({
  'seña': sena,
  confianza,
  es_seña: true,
  motivo: null,
  alternativas: [
    { 'seña': 'Mi', confianza: 0.2 },
    { 'seña': 'Yo', confianza: 0.1 },
  ],
  ...extra,
});

const intento = ({ jpeg = respuesta('Dolor', 0.9), lm = respuesta('Dolor', 0.88), jpegMs = 1200, lmMs = 800, ext } = {}) =>
  buildShadowRecord({
    id: 'x',
    at: '2026-12-09T13:00:00.000Z',
    jpeg: { ok: true, ms: jpegMs, data: jpeg },
    lm: { ok: true, ms: lmMs, prepMs: 20, reqMs: lmMs - 20, data: lm },
    extraction: ext ?? { estado: 'listo', frames: 3, saltados: 0, ms: [40, 50, 60] },
    bytes: { jpeg: 1_500_000, lm: 126_000 },
  });

describe('percentile', () => {
  test('interpola y tolera vacíos', () => {
    expect(percentile([], 50)).toBeNull();
    expect(percentile([7], 95)).toBe(7);
    expect(percentile([1, 2, 3, 4, 5], 50)).toBe(3);
    expect(percentile([10, 20], 50)).toBe(15);
    expect(percentile([1, 2, 3, 4, 100], 95)).toBeCloseTo(80.8, 5);
    expect(percentile([3, NaN, 1], 50)).toBe(2);
  });
});

describe('summarizeResponse', () => {
  test('top-3 = mejor + 2 alternativas', () => {
    expect(summarizeResponse(respuesta('Dolor', 0.91234))).toMatchObject({
      sena: 'Dolor',
      conf: 0.9123,
      esSena: true,
      top3: ['Dolor', 'Mi', 'Yo'],
    });
  });
});

describe('buildShadowRecord', () => {
  test('compara top-1, top-3 y «es seña» de ambos caminos', () => {
    const igual = intento();
    expect(igual.top1Match).toBe(true);
    expect(igual.esSenaMatch).toBe(true);
    const distinto = intento({ lm: respuesta('Mi', 0.6) });
    expect(distinto.top1Match).toBe(false);
    expect(distinto.top3Match).toBe(true); // 'Dolor' no está en el top-3 de lm pero 'Mi' sí en el de jpeg
  });

  test('si un camino falla no hay comparación y el error queda registrado', () => {
    const record = buildShadowRecord({
      id: 'x',
      at: 't',
      jpeg: { ok: true, ms: 900, data: respuesta('Dolor', 0.9) },
      lm: { ok: false, ms: 5000, error: new Error('Sin respuesta en 5 s') },
    });
    expect(record.top1Match).toBeNull();
    expect(record.lm).toEqual({ ok: false, ms: 5000, error: 'Sin respuesta en 5 s' });
  });

  test('guarda los ms por cuadro y la extracción', () => {
    expect(intento().ext).toEqual({ estado: 'listo', frames: 3, jpegFrames: null, saltados: 0, ms: [40, 50, 60] });
  });
});

describe('appendRecord', () => {
  test('conserva solo los más recientes', () => {
    let lista = [];
    for (let i = 0; i < 205; i += 1) lista = appendRecord(lista, { i }, 200);
    expect(lista).toHaveLength(200);
    expect(lista[0]).toEqual({ i: 5 });
    expect(lista[199]).toEqual({ i: 204 });
  });

  test('tolera un registro corrupto', () => {
    expect(appendRecord(null, { i: 1 })).toEqual([{ i: 1 }]);
  });
});

describe('summarizeShadowLog', () => {
  test('sin registros: sin datos', () => {
    const summary = summarizeShadowLog([]);
    expect(summary.verdict).toBe('sin-datos');
    expect(summary.comparable).toBe(0);
    expect(summary.criteria.every((c) => c.ok === null)).toBe(true);
  });

  test('pocos intentos buenos: pendiente (faltan hasta 30)', () => {
    const summary = summarizeShadowLog(Array.from({ length: 10 }, () => intento()));
    expect(summary.verdict).toBe('pendiente');
    expect(summary.comparable).toBe(10);
    expect(summary.top1Recognized).toBe(1);
  });

  test('30 intentos buenos, más rápidos y sin errores: GO', () => {
    const summary = summarizeShadowLog(Array.from({ length: 30 }, () => intento()));
    expect(summary.verdict).toBe('go');
    expect(summary.criteria.map((c) => c.ok)).toEqual([true, true, true, true]);
    expect(summary.latency.lmP50).toBe(800);
    expect(summary.latency.jpegP50).toBe(1200);
    expect(summary.bytes).toEqual({ jpegMedian: 1_500_000, landmarksMedian: 126_000 });
  });

  test('coincidencia bajo 90 %: NO-GO', () => {
    const records = [
      ...Array.from({ length: 26 }, () => intento()),
      ...Array.from({ length: 4 }, () => intento({ lm: respuesta('Mi', 0.7) })),
    ];
    const summary = summarizeShadowLog(records);
    expect(summary.top1Recognized).toBeCloseTo(26 / 30, 5);
    expect(summary.verdict).toBe('no-go');
    expect(summary.criteria[0].ok).toBe(false);
  });

  test('más lento que el camino actual: NO-GO', () => {
    const summary = summarizeShadowLog(Array.from({ length: 30 }, () => intento({ lmMs: 1500, jpegMs: 1200 })));
    expect(summary.verdict).toBe('no-go');
    expect(summary.criteria.find((c) => c.id === 'latencia').ok).toBe(false);
  });

  test('un solo error del camino nuevo es NO-GO aunque falten intentos', () => {
    const fallido = buildShadowRecord({
      id: 'e',
      at: 't',
      jpeg: { ok: true, ms: 900, data: respuesta('Dolor', 0.9) },
      lm: { ok: false, ms: 10, error: 'HTTP 422: payload' },
    });
    const summary = summarizeShadowLog([intento(), fallido]);
    expect(summary.errors.landmarks).toBe(1);
    expect(summary.verdict).toBe('no-go');
  });

  test('el extractor que se apagó por presupuesto cuenta como error', () => {
    const summary = summarizeShadowLog([intento({ ext: { estado: 'presupuesto', ms: [200] } })]);
    expect(summary.errors.extractor).toBe(1);
    expect(summary.verdict).toBe('no-go');
  });

  test('congelamientos: p95 y máximo por cuadro del celular', () => {
    const lento = intento({ ext: { estado: 'listo', ms: [300, 320, 600] } });
    const summary = summarizeShadowLog([lento]);
    expect(summary.frameMs.max).toBe(600);
    expect(summary.criteria.find((c) => c.id === 'congelamientos').ok).toBe(false);
    const bien = summarizeShadowLog([intento({ ext: { estado: 'listo', ms: [40, 55, 70, 80] } })]);
    expect(bien.frameMs.p50).toBeCloseTo(62.5, 5);
    expect(bien.criteria.find((c) => c.id === 'congelamientos').ok).toBe(true);
  });

  test('la coincidencia del criterio mira los intentos reconocidos por el camino actual', () => {
    const rechazado = intento({
      jpeg: respuesta('ninguna', 0.8, { es_seña: false, motivo: 'poco_movimiento' }),
      lm: respuesta('Mi', 0.4, { es_seña: false, motivo: 'poco_movimiento' }),
    });
    const summary = summarizeShadowLog([intento(), rechazado]);
    expect(summary.comparable).toBe(2);
    expect(summary.recognized).toBe(1);
    expect(summary.top1All).toBe(0.5);
    expect(summary.top1Recognized).toBe(1);
    expect(summary.esSenaAgreement).toBe(1);
  });

  test('los tramos en principal cuentan respaldos y errores', () => {
    const ok = buildPrimaryRecord({ id: 'p', at: 't', lm: { ok: true, ms: 700, data: respuesta('Dolor', 0.9) } });
    const respaldo = buildPrimaryRecord({
      id: 'p2',
      at: 't',
      lm: { ok: false, ms: 5000, error: 'Sin respuesta en 5 s' },
      fallbackReason: 'Sin respuesta en 5 s',
    });
    const summary = summarizeShadowLog([ok, respaldo]);
    expect(summary.primary).toBe(2);
    expect(summary.fallbacks).toBe(1);
    expect(summary.errors.landmarks).toBe(1);
  });
});

describe('formatSummary', () => {
  test('texto plano para copiar o compartir', () => {
    const text = formatSummary(summarizeShadowLog(Array.from({ length: 30 }, () => intento())), {
      at: '2026-12-09T13:30:00Z',
      appVersion: '1.0.0',
      server: 'https://x.hf.space',
    });
    expect(text).toContain('Veredicto: GO');
    expect(text).toContain('Intentos: 30');
    expect(text).toContain('Coincidencia top-1');
    expect(text).toContain('p50/p95');
    expect(text).toContain('https://x.hf.space');
  });
});
