import { cameraColors, darkColors, lightColors, mascotColors } from '../tokens/colors';
import { darkGradients, lightGradients } from '../tokens/gradients';

// Verifica WCAG 2.1 AA (4.5:1 texto normal) para las combinaciones que la UI
// realmente usa. Si cambias un color de la paleta y este test falla, el cambio
// deja texto ilegible para personas con baja visión.

function luminance(hex) {
  const channels = [1, 3, 5]
    .map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2];
}

export function contrastRatio(a, b) {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

const TEXT_PAIRS = [
  ['textPrimary', 'background'],
  ['textPrimary', 'surface'],
  ['textSecondary', 'surface'],
  ['textSecondary', 'background'],
  ['textMuted', 'surface'],
  ['textMuted', 'surfaceRaised'],
  ['primary', 'surface'],
  ['primaryContrast', 'primary'],
  ['successText', 'surface'],
  ['dangerText', 'surface'],
  ['warningText', 'surface'],
  ['infoText', 'surface'],
  ['goldText', 'surface'],
  ['onSuccess', 'success'],
  ['onDanger', 'danger'],
  ['onWarning', 'warning'],
  ['onInfo', 'info'],
  ['navInactive', 'surface'],
];

describe.each([
  ['claro', lightColors, lightGradients],
  ['oscuro', darkColors, darkGradients],
])('contraste AA — tema %s', (_name, colors, gradients) => {
  test.each(TEXT_PAIRS)('%s sobre %s ≥ 4.5', (fg, bg) => {
    expect(contrastRatio(colors[fg], colors[bg])).toBeGreaterThanOrEqual(4.5);
  });

  test('texto sobre todos los colores del degradé de marca ≥ 4.5', () => {
    gradients.brand.colors.forEach((stop) => {
      expect(contrastRatio(colors.primaryContrast, stop)).toBeGreaterThanOrEqual(4.5);
    });
  });

  test('texto sobre el degradé de cabecera (hero, celebración) ≥ 4.5', () => {
    gradients.header.colors.forEach((stop) => {
      expect(contrastRatio(colors.onHeader, stop)).toBeGreaterThanOrEqual(4.5);
    });
  });

  test('ambos temas definen exactamente los mismos tokens', () => {
    expect(Object.keys(colors).sort()).toEqual(Object.keys(lightColors).sort());
    expect(Object.keys(gradients).sort()).toEqual(Object.keys(lightGradients).sort());
  });
});

// Escenario de cámara (igual en ambos temas): el texto va sobre el fondo o
// sobre los paneles, y los botones llevan texto blanco sobre su relleno.
const CAMERA_TEXT = ['text', 'textStrong', 'textSoft', 'textMuted', 'accent', 'highlight', 'success', 'danger', 'dangerLight', 'warning'];

describe('contraste AA — escenario de cámara', () => {
  test.each(CAMERA_TEXT.flatMap((fg) => [[fg, 'stage'], [fg, 'surface']]))('%s sobre %s ≥ 4.5', (fg, bg) => {
    expect(contrastRatio(cameraColors[fg], cameraColors[bg])).toBeGreaterThanOrEqual(4.5);
  });

  test.each([
    ['text', 'primary'],
    ['text', 'dangerFill'],
    ['stage', 'highlight'],
  ])('%s sobre %s ≥ 4.5', (fg, bg) => {
    expect(contrastRatio(cameraColors[fg], cameraColors[bg])).toBeGreaterThanOrEqual(4.5);
  });
});

// Gesti es una ilustración de colores fijos: solo se cuida que la bufanda siga
// siendo el violeta de marca y que el contorno (un tono oscuro del propio
// color, no negro) se distinga del cuerpo y del vientre.
describe('mascota Gesti', () => {
  test('la bufanda es el primario del tema claro', () => {
    expect(mascotColors.scarf).toBe(lightColors.primary);
  });

  test.each(['olive', 'yellow'])('el contorno oliva oscuro contrasta con %s (≥ 2.5:1, contorno suave)', (key) => {
    expect(contrastRatio(mascotColors.oliveDeep, mascotColors[key])).toBeGreaterThanOrEqual(2.5);
  });

  test('el contorno azul de las alas se distingue del azul de las plumas', () => {
    expect(contrastRatio(mascotColors.blueDark, mascotColors.blue)).toBeGreaterThanOrEqual(1.8);
  });

  test('todos los tonos son hex de 6 dígitos', () => {
    Object.values(mascotColors).forEach((c) => expect(c).toMatch(/^#[0-9A-F]{6}$/i));
  });
});
