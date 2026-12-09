import { chooseRecognitionPath, desiredExtractorMode, parseCapability } from '../recognitionPath';

const anuncio = () => ({
  landmarks: {
    version: 1,
    spec_id: 'abc123def456',
    pose_indices: [0, 1, 2, 11, 12, 15, 16],
    cara_indices: [0, 1, 4, 477],
    max_cuadros: 120,
    extraccion: { fps_muestreo: 30, confianza_deteccion: 0.5, confianza_landmarks: 0.5 },
    modelo_task: { ruta: '/modelos/holistic_landmarker.task', bytes: 13683609, sha256: 'a'.repeat(64) },
  },
});

describe('parseCapability', () => {
  test('lee lo que anuncia el servidor', () => {
    expect(parseCapability(anuncio())).toEqual({
      ok: true,
      specId: 'abc123def456',
      poseIndices: [0, 1, 2, 11, 12, 15, 16],
      caraIndices: [0, 1, 4, 477],
      maxFrames: 120,
      detectionConfidence: 0.5,
      landmarksConfidence: 0.5,
      task: { path: '/modelos/holistic_landmarker.task', bytes: 13683609, sha256: 'a'.repeat(64) },
    });
  });

  test.each([
    ['servidor viejo sin el campo', {}],
    ['campo en null (modelo no cargado)', { landmarks: null }],
    ['respuesta que no es un objeto', null],
    ['versión desconocida', (() => { const a = anuncio(); a.landmarks.version = 2; return a; })()],
    ['sin spec_id', (() => { const a = anuncio(); a.landmarks.spec_id = ''; return a; })()],
    ['índices de pose fuera de rango', (() => { const a = anuncio(); a.landmarks.pose_indices = [0, 40]; return a; })()],
    ['índices de cara vacíos', (() => { const a = anuncio(); a.landmarks.cara_indices = []; return a; })()],
    ['índices de cara con texto', (() => { const a = anuncio(); a.landmarks.cara_indices = ['1']; return a; })()],
    ['max_cuadros inválido', (() => { const a = anuncio(); a.landmarks.max_cuadros = 0; return a; })()],
    ['sin confianzas', (() => { const a = anuncio(); a.landmarks.extraccion = {}; return a; })()],
    ['modelo sin servir', (() => { const a = anuncio(); a.landmarks.modelo_task = null; return a; })()],
    ['sha256 mal formado', (() => { const a = anuncio(); a.landmarks.modelo_task.sha256 = 'xyz'; return a; })()],
    ['ruta relativa', (() => { const a = anuncio(); a.landmarks.modelo_task.ruta = 'modelos/x.task'; return a; })()],
  ])('%s: no usa landmarks', (_nombre, root) => {
    const result = parseCapability(root);
    expect(result.ok).toBe(false);
    expect(typeof result.reason).toBe('string');
  });
});

describe('desiredExtractorMode', () => {
  const ok = { ok: true };
  test.each([
    [{ primaryOn: false, shadowOn: false, capability: ok }, 'off'],
    [{ primaryOn: false, shadowOn: true, capability: ok }, 'shadow'],
    [{ primaryOn: true, shadowOn: false, capability: ok }, 'landmarks'],
    [{ primaryOn: true, shadowOn: true, capability: ok }, 'landmarks'], // gana el principal
    [{ primaryOn: true, shadowOn: true, capability: { ok: false } }, 'off'],
    [{ primaryOn: true, shadowOn: true, capability: null }, 'off'],
  ])('%j → %s', (args, esperado) => {
    expect(desiredExtractorMode(args)).toBe(esperado);
  });
});

describe('chooseRecognitionPath', () => {
  const base = {
    primaryOn: false,
    shadowOn: false,
    capability: { ok: true },
    extractorState: 'listo',
    tramoLandmarks: { estado: 'ok' },
  };

  test('sin flags: camino JPEG de siempre', () => {
    expect(chooseRecognitionPath(base)).toEqual({ path: 'jpeg', reason: null });
  });

  test('sombra y principal', () => {
    expect(chooseRecognitionPath({ ...base, shadowOn: true }).path).toBe('shadow');
    expect(chooseRecognitionPath({ ...base, primaryOn: true }).path).toBe('landmarks');
  });

  test('si ambos están activos gana el principal (no hay sombra)', () => {
    expect(chooseRecognitionPath({ ...base, primaryOn: true, shadowOn: true }).path).toBe('landmarks');
  });

  test.each([
    ['el servidor no anuncia landmarks', { capability: { ok: false, reason: 'El servidor no anuncia landmarks' } }],
    ['sin capacidad todavía', { capability: null }],
    ['el extractor aún carga', { extractorState: 'cargando' }],
    ['el extractor falló al cargar', { extractorState: 'error' }],
    ['el extractor superó el presupuesto', { extractorState: 'presupuesto' }],
    ['el visor no mandó landmarks del tramo', { tramoLandmarks: undefined }],
    ['el tramo salió sin datos', { tramoLandmarks: { estado: 'sin-datos' } }],
  ])('respaldo a JPEG cuando %s', (_motivo, cambio) => {
    ['primaryOn', 'shadowOn'].forEach((flag) => {
      const result = chooseRecognitionPath({ ...base, [flag]: true, ...cambio });
      expect(result.path).toBe('jpeg');
      expect(result.reason).toEqual(expect.any(String));
    });
  });
});
