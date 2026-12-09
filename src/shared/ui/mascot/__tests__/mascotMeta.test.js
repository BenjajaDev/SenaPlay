import meta from '../../../../../assets/mascota/gesti_meta.json';
import { getEyelids, getFloor } from '../mascotMeta';

// Valida el gesti_meta.json REAL (el que escribe procesar_ilustrada.py).
describe('gesti_meta.json', () => {
  const unit = (n) => typeof n === 'number' && n >= 0 && n <= 1;

  test('tiene la forma esperada', () => {
    expect(meta.version).toBe(1);
    expect(unit(meta.suelo)).toBe(true);
    expect(typeof meta.poses).toBe('object');
  });

  // Mientras no lleguen las imágenes finales el meta puede estar sin poses.
  test('cada pose declarada tiene ojos normalizados y colores válidos', () => {
    Object.entries(meta.poses).forEach(([pose, entry]) => {
      expect(['saluda', 'senala', 'celebra', 'piensa']).toContain(pose);
      expect(Array.isArray(entry.ojos)).toBe(true);
      entry.ojos.forEach((eye) => {
        ['cx', 'cy', 'rx', 'ry'].forEach((key) => expect(unit(eye[key])).toBe(true));
      });
      if (entry.ojos.length > 0) {
        expect(entry.parpado).toMatch(/^#[0-9a-f]{6}$/i);
        expect(entry.parpadoBorde).toMatch(/^#[0-9a-f]{6}$/i);
      }
    });
  });

  test('getEyelids y getFloor leen el meta sin romper con poses ausentes', () => {
    expect(getFloor()).toBeGreaterThan(0);
    expect(getEyelids('no-existe')).toBeNull();
  });
});
