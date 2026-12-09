// Registro y resumen de la prueba de extracción en el celular (JS puro).
//
// Cada intento comparado deja un registro `tipo: 'sombra'` con lo que respondió cada camino
// (JPEG y landmarks), sus latencias y el costo en el celular. Los tramos en modo principal
// dejan un registro `tipo: 'principal'` (con el motivo si hubo respaldo al JPEG).
// `summarizeShadowLog` los resume contra los criterios de go/no-go (docs/12).

import { CRITERIA, SHADOW_LOG_MAX } from './extractionConfig';

const round = (value, digits = 0) => {
  const k = 10 ** digits;
  return Math.round(value * k) / k;
};

/** Percentil por interpolación lineal; null sin datos. */
export function percentile(values, p) {
  const sorted = values.filter((v) => Number.isFinite(v)).sort((a, b) => a - b);
  if (!sorted.length) return null;
  if (sorted.length === 1) return sorted[0];
  const rank = (p / 100) * (sorted.length - 1);
  const low = Math.floor(rank);
  const high = Math.ceil(rank);
  return sorted[low] + (sorted[high] - sorted[low]) * (rank - low);
}

/** Lo esencial de una respuesta de /clasificar_frames o /clasificar_landmarks. */
export function summarizeResponse(data) {
  const alternatives = Array.isArray(data?.alternativas) ? data.alternativas : [];
  return {
    sena: data['seña'],
    conf: round(Number(data.confianza) || 0, 4),
    esSena: Boolean(data.es_seña),
    motivo: data.motivo ?? null,
    top3: [data['seña'], ...alternatives.map((a) => a['seña'])].slice(0, 3),
    top3Conf: [Number(data.confianza) || 0, ...alternatives.map((a) => Number(a.confianza) || 0)]
      .slice(0, 3)
      .map((c) => round(c, 4)),
  };
}

function errorMessage(error) {
  return String((error && error.message) || error || 'error').slice(0, 160);
}

/** Un camino del intento: { ok, ms, …respuesta } o { ok: false, ms, error }. */
function pathEntry(result) {
  if (!result) return null;
  if (!result.ok) return { ok: false, ms: round(result.ms ?? 0), error: errorMessage(result.error) };
  const entry = { ok: true, ms: round(result.ms), ...summarizeResponse(result.data) };
  if (result.prepMs != null) entry.prepMs = round(result.prepMs);
  if (result.reqMs != null) entry.reqMs = round(result.reqMs);
  return entry;
}

/** Resumen compacto del costo de extraer en el celular (ms por cuadro, cuadros saltados…). */
export function summarizeExtraction(info) {
  if (!info) return null;
  const ms = (info.ms || []).filter(Number.isFinite).map((v) => round(v));
  return {
    estado: info.estado || null,
    // El visor manda los cuadros mismos en `frames`: en el registro solo importa cuántos fueron.
    frames: Array.isArray(info.frames) ? info.frames.length : (info.frames ?? ms.length),
    jpegFrames: info.jpegFrames ?? null,
    saltados: info.saltados ?? 0,
    ms,
  };
}

/** Registro de un intento en modo sombra. */
export function buildShadowRecord({ id, at, jpeg, lm, extraction, bytes }) {
  const a = pathEntry(jpeg);
  const b = pathEntry(lm);
  const comparable = Boolean(a?.ok && b?.ok);
  return {
    tipo: 'sombra',
    id,
    t: at,
    jpeg: a,
    lm: b,
    top1Match: comparable ? a.sena === b.sena : null,
    top3Match: comparable ? b.top3.includes(a.sena) || a.top3.includes(b.sena) : null,
    esSenaMatch: comparable ? a.esSena === b.esSena : null,
    bytes: { jpeg: bytes?.jpeg ?? null, lm: bytes?.lm ?? null },
    ext: summarizeExtraction(extraction),
  };
}

/** Registro de un tramo en modo principal (con o sin respaldo al JPEG). */
export function buildPrimaryRecord({ id, at, lm, fallbackReason, extraction, bytes }) {
  return {
    tipo: 'principal',
    id,
    t: at,
    lm: pathEntry(lm),
    respaldo: fallbackReason ? errorMessage(fallbackReason) : null,
    bytes: { jpeg: bytes?.jpeg ?? null, lm: bytes?.lm ?? null },
    ext: summarizeExtraction(extraction),
  };
}

/** Agrega un registro y conserva solo los `max` más recientes. */
export function appendRecord(records, record, max = SHADOW_LOG_MAX) {
  const next = [...(Array.isArray(records) ? records : []), record];
  return next.length > max ? next.slice(next.length - max) : next;
}

const rate = (hits, total) => (total ? hits / total : null);

function criterion(id, label, value, target, ok, detail) {
  return { id, label, value, target, ok, detail };
}

const fmtPct = (r) => (r == null ? '—' : `${Math.round(r * 100)} %`);
const fmtMs = (v) => (v == null ? '—' : `${Math.round(v)} ms`);

/**
 * Resume el registro contra los criterios de la prueba.
 * `verdict`: 'sin-datos' (nada), 'pendiente' (faltan intentos) | 'go' | 'no-go'.
 */
export function summarizeShadowLog(records = []) {
  const shadow = records.filter((r) => r.tipo === 'sombra');
  const primary = records.filter((r) => r.tipo === 'principal');
  const comparable = shadow.filter((r) => r.top1Match !== null);
  // Intentos «reconocidos»: donde el camino actual dijo que era una seña. Es donde importa
  // coincidir; cuando ambos descartan el tramo, la clase «mejor» es ruido.
  const recognized = comparable.filter((r) => r.jpeg.esSena);

  const top1All = rate(comparable.filter((r) => r.top1Match).length, comparable.length);
  const top1Recognized = rate(recognized.filter((r) => r.top1Match).length, recognized.length);
  const top3All = rate(comparable.filter((r) => r.top3Match).length, comparable.length);
  const esSenaAgreement = rate(comparable.filter((r) => r.esSenaMatch).length, comparable.length);
  // El criterio usa los reconocidos; si aún no hay ninguno, todos los comparables.
  const top1Criterion = recognized.length ? top1Recognized : top1All;

  const jpegMs = shadow.filter((r) => r.jpeg?.ok).map((r) => r.jpeg.ms);
  const lmMs = shadow.filter((r) => r.lm?.ok).map((r) => r.lm.ms);
  // Latencias de pares donde ambos respondieron: es la comparación justa.
  const pairJpeg = comparable.map((r) => r.jpeg.ms);
  const pairLm = comparable.map((r) => r.lm.ms);

  const lmErrors = [...shadow, ...primary].filter((r) => r.lm && !r.lm.ok);
  const jpegErrors = shadow.filter((r) => r.jpeg && !r.jpeg.ok);
  const fallbacks = primary.filter((r) => r.respaldo);

  const frameMs = [...shadow, ...primary].flatMap((r) => r.ext?.ms || []);
  const frameP50 = percentile(frameMs, 50);
  const frameP95 = percentile(frameMs, 95);
  const frameMax = frameMs.length ? Math.max(...frameMs) : null;
  const extractorErrors = [...shadow, ...primary].filter(
    (r) => r.ext && ['error', 'presupuesto'].includes(r.ext.estado),
  );

  const bytesJpeg = shadow.map((r) => r.bytes?.jpeg).filter(Number.isFinite);
  const bytesLm = shadow.map((r) => r.bytes?.lm).filter(Number.isFinite);

  const medianJpeg = percentile(pairJpeg, 50);
  const medianLm = percentile(pairLm, 50);

  const criteria = [
    criterion(
      'top1',
      'Coincidencia top-1 con el camino actual',
      top1Criterion,
      CRITERIA.top1Agreement,
      top1Criterion == null ? null : top1Criterion >= CRITERIA.top1Agreement,
      recognized.length ? `${recognized.length} intentos reconocidos` : `${comparable.length} intentos comparados`,
    ),
    criterion(
      'latencia',
      'Latencia total menor que la actual (mediana)',
      medianLm,
      medianJpeg,
      medianLm == null || medianJpeg == null ? null : medianLm < medianJpeg,
      `landmarks ${fmtMs(medianLm)} · JPEG ${fmtMs(medianJpeg)}`,
    ),
    criterion(
      'errores',
      'Cero errores en el camino de landmarks',
      lmErrors.length + extractorErrors.length,
      0,
      shadow.length + primary.length ? lmErrors.length + extractorErrors.length === 0 : null,
      `${lmErrors.length} del servidor o la red · ${extractorErrors.length} del extractor`,
    ),
    criterion(
      'congelamientos',
      'Sin congelamientos en el celular',
      frameP95,
      CRITERIA.frameMsP95,
      frameMs.length ? frameP95 <= CRITERIA.frameMsP95 && frameMax <= CRITERIA.frameMsMax : null,
      `p50 ${fmtMs(frameP50)} · p95 ${fmtMs(frameP95)} · máx ${fmtMs(frameMax)} por cuadro`,
    ),
  ];

  const enough = comparable.length >= CRITERIA.minAttempts;
  const known = criteria.filter((c) => c.ok !== null);
  let verdict = 'sin-datos';
  if (records.length) verdict = 'pendiente';
  // Un error del camino nuevo es no-go aunque falten intentos: no hace falta esperar más.
  if (criteria.find((c) => c.id === 'errores')?.ok === false) verdict = 'no-go';
  else if (enough && known.length === criteria.length) verdict = criteria.every((c) => c.ok) ? 'go' : 'no-go';

  return {
    total: records.length,
    shadow: shadow.length,
    primary: primary.length,
    comparable: comparable.length,
    recognized: recognized.length,
    minAttempts: CRITERIA.minAttempts,
    top1All,
    top1Recognized,
    top3All,
    esSenaAgreement,
    latency: {
      jpegP50: percentile(jpegMs, 50),
      jpegP95: percentile(jpegMs, 95),
      lmP50: percentile(lmMs, 50),
      lmP95: percentile(lmMs, 95),
    },
    errors: { landmarks: lmErrors.length, jpeg: jpegErrors.length, extractor: extractorErrors.length },
    fallbacks: fallbacks.length,
    frameMs: { p50: frameP50, p95: frameP95, max: frameMax, n: frameMs.length },
    bytes: {
      jpegMedian: percentile(bytesJpeg, 50),
      landmarksMedian: percentile(bytesLm, 50),
    },
    criteria,
    verdict,
  };
}

const VERDICT_TEXT = {
  'sin-datos': 'SIN DATOS',
  pendiente: 'PENDIENTE (faltan intentos)',
  go: 'GO',
  'no-go': 'NO-GO',
};

export function verdictLabel(verdict) {
  return VERDICT_TEXT[verdict] || verdict;
}

const fmtBytes = (v) => (v == null ? '—' : v >= 1024 * 1024 ? `${(v / 1024 / 1024).toFixed(1)} MB` : `${Math.round(v / 1024)} KB`);

/** Texto plano del resumen, para copiar o compartir. */
export function formatSummary(summary, { at = new Date().toISOString(), appVersion, server } = {}) {
  const lines = [
    'Extracción de landmarks en el celular · resumen de la prueba',
    `Fecha: ${at}${appVersion ? ` · app ${appVersion}` : ''}${server ? ` · servidor ${server}` : ''}`,
    `Veredicto: ${verdictLabel(summary.verdict)}`,
    `Intentos: ${summary.total} (sombra ${summary.shadow}, principal ${summary.primary}) · comparables ${summary.comparable}/${summary.minAttempts} mínimo`,
    '',
    ...summary.criteria.map((c) => {
      const mark = c.ok === null ? '?' : c.ok ? 'OK' : 'FALLA';
      return `[${mark}] ${c.label}: ${c.id === 'top1' ? fmtPct(c.value) : c.detail}${c.id === 'top1' ? ` (meta ${fmtPct(c.target)}; ${c.detail})` : ''}`;
    }),
    '',
    `Coincidencia top-1 (todos los comparables): ${fmtPct(summary.top1All)} · top-3: ${fmtPct(summary.top3All)} · mismo «es seña»: ${fmtPct(summary.esSenaAgreement)}`,
    `Latencia JPEG p50/p95: ${fmtMs(summary.latency.jpegP50)} / ${fmtMs(summary.latency.jpegP95)}`,
    `Latencia landmarks p50/p95: ${fmtMs(summary.latency.lmP50)} / ${fmtMs(summary.latency.lmP95)}`,
    `Celular, ms por cuadro p50/p95/máx: ${fmtMs(summary.frameMs.p50)} / ${fmtMs(summary.frameMs.p95)} / ${fmtMs(summary.frameMs.max)} (${summary.frameMs.n} cuadros)`,
    `Bytes por tramo (mediana): JPEG ${fmtBytes(summary.bytes.jpegMedian)} · landmarks ${fmtBytes(summary.bytes.landmarksMedian)}`,
    `Errores: landmarks ${summary.errors.landmarks} · extractor ${summary.errors.extractor} · JPEG ${summary.errors.jpeg} · respaldos ${summary.fallbacks}`,
  ];
  return lines.join('\n');
}
