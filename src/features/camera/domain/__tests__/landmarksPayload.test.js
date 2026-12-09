import {
  buildLandmarksPayload,
  bytesToBase64,
  jpegBodyBytes,
  payloadBytes,
} from '../landmarksPayload';

// El MISMO fixture lo verifica el codificador de referencia de Python
// (ai_module/tests/test_landmarks.py): si cambian los bytes en un lado, falla el otro.
// eslint-disable-next-line import/no-relative-packages
const fixture = require('../../../../../ai_module/tests/fixtures/landmarks_payload.json');

const perfil = {
  specId: fixture.perfil.spec_id,
  poseIndices: fixture.perfil.pose_indices,
  caraIndices: fixture.perfil.cara_indices,
};

describe('bytesToBase64', () => {
  test.each([
    [[], ''],
    [[102], 'Zg=='],
    [[102, 111], 'Zm8='],
    [[102, 111, 111], 'Zm9v'],
    [[102, 111, 111, 98, 97, 114], 'Zm9vYmFy'],
    [[255, 254, 253, 252], '//79/A=='],
  ])('%j', (bytes, esperado) => {
    expect(bytesToBase64(Uint8Array.from(bytes))).toBe(esperado);
    expect(esperado).toBe(Buffer.from(bytes).toString('base64'));
  });
});

describe('buildLandmarksPayload', () => {
  test('produce exactamente los bytes del fixture compartido con el servidor', () => {
    expect(buildLandmarksPayload({ frames: fixture.frames, fps: fixture.fps, perfil })).toEqual(fixture.payload);
  });

  test('los flujos de float32 son little-endian y tienen el largo del contrato', () => {
    const payload = buildLandmarksPayload({ frames: fixture.frames, fps: 15, perfil });
    const manos = Buffer.from(payload.manos, 'base64');
    expect(manos.length).toBe(3 * 2 * 21 * 3 * 4);
    expect(Buffer.from(payload.pose, 'base64').length).toBe(3 * 3 * 3 * 4);
    expect(Buffer.from(payload.cara, 'base64').length).toBe(3 * 2 * 3 * 4);
    // Cuadro 0, mano derecha (índice 1), primer valor
    expect(manos.readFloatLE((0 * 2 + 1) * 63 * 4)).toBeCloseTo(0.25, 6);
    // Cuadro 1, mano izquierda (índice 0), primer valor
    expect(manos.readFloatLE((1 * 2 + 0) * 63 * 4)).toBeCloseTo(-0.1, 6);
  });

  test('las presencias marcan 1 donde hay datos y 0 donde la parte falta', () => {
    const payload = buildLandmarksPayload({ frames: fixture.frames, fps: 15, perfil });
    expect([...Buffer.from(payload.presencia_manos, 'base64')]).toEqual([0, 1, 1, 1, 0, 0]);
    expect([...Buffer.from(payload.presencia_pose, 'base64')]).toEqual([1, 1, 0]);
    expect([...Buffer.from(payload.presencia_cara, 'base64')]).toEqual([1, 0, 0]);
  });

  test('un cuadro vacío no deja basura en los flujos', () => {
    const vacio = { izq: null, der: null, pose: null, cara: null };
    const payload = buildLandmarksPayload({ frames: [vacio, vacio], fps: 15, perfil });
    expect(Buffer.from(payload.manos, 'base64').every((b) => b === 0)).toBe(true);
    expect(payload.n_frames).toBe(2);
  });

  test.each([
    ['sin cuadros', { frames: [], fps: 15 }, /sin|no trae/i],
    ['fps cero', { frames: fixture.frames, fps: 0 }, /fps/],
    ['fps mayor a 60', { frames: fixture.frames, fps: 61 }, /fps/],
    ['mano con largo equivocado', { frames: [{ izq: [1, 2, 3], der: null, pose: null, cara: null }], fps: 15 }, /izq/],
    ['pose con largo equivocado', { frames: [{ izq: null, der: null, pose: [1, 2, 3], cara: null }], fps: 15 }, /pose/],
    [
      'valor no finito',
      { frames: [{ izq: null, der: null, pose: [0, 0, 0, 0, 0, 0, 0, 0, NaN], cara: null }], fps: 15 },
      /no finito/,
    ],
  ])('rechaza %s', (_nombre, args, mensaje) => {
    expect(() => buildLandmarksPayload({ ...args, perfil })).toThrow(mensaje);
  });
});

describe('tamaño', () => {
  test('un tramo realista de 45 cuadros pesa una fracción del camino JPEG', () => {
    const pose = new Array(17 * 3).fill(0.5);
    const cara = new Array(116 * 3).fill(0.5);
    const mano = new Array(63).fill(0.5);
    const frames = Array.from({ length: 45 }, () => ({ izq: mano, der: mano, pose, cara }));
    const real = {
      specId: 'x'.repeat(12),
      poseIndices: Array.from({ length: 17 }, (_, i) => i),
      caraIndices: Array.from({ length: 116 }, (_, i) => i),
    };
    const payload = buildLandmarksPayload({ frames, fps: 15, perfil: real });
    const bytes = payloadBytes(payload);
    expect(bytes).toBeLessThan(140 * 1024); // ~126 KB medidos con el servidor real
    // Un JPEG de 480 px a calidad 0,7 ronda 15-40 KB por cuadro en base64.
    const jpeg = Array.from({ length: 45 }, () => 'A'.repeat(15 * 1024));
    expect(jpegBodyBytes(jpeg, 15)).toBeGreaterThan(bytes * 4);
  });
});
