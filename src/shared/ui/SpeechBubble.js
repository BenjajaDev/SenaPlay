import { useMemo } from 'react';
import { StyleSheet, View } from 'react-native';
import { useAppTheme } from '../theme/ThemeProvider';

const TAIL_SIZE = 16; // lado del cuadrado que, girado 45°, forma la colita
const BORDER = 2;

/**
 * Globo de diálogo de Gesti con identidad de marca: superficie del tema, borde
 * y colita en `primary` (violeta en claro, dorado en oscuro) y esquinas `xl`.
 *
 * La colita apunta hacia Gesti: `tail` es el lado del globo donde sale
 * ('left' | 'right' | 'top' | 'bottom' | 'none'). `tailOffset` la corre desde
 * el inicio de ese lado (por defecto 26 px en los costados; centrada arriba y
 * abajo). Se dibuja con un cuadrado girado 45° (sin SVG ni imágenes): su relleno
 * tapa el borde del globo y solo se pintan los dos bordes que miran afuera.
 *
 * Presentacional y estático: quien lo usa decide si anima su aparición.
 */
export default function SpeechBubble({ tail = 'left', tailOffset, children, style, contentStyle, testID }) {
  const theme = useAppTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const vertical = tail === 'top' || tail === 'bottom';
  const offset = tailOffset ?? (vertical ? null : 26);

  return (
    <View testID={testID} style={[styles.wrap, style]}>
      <View style={[styles.bubble, contentStyle]}>{children}</View>
      {tail !== 'none' ? (
        <View
          testID={testID ? `${testID}-tail` : 'speech-bubble-tail'}
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
          pointerEvents="none"
          style={[styles.tail, tailPlacement(tail, offset)]}
        />
      ) : null}
    </View>
  );
}

/**
 * Posición y bordes de la colita. Al girar el cuadrado 45° en sentido horario,
 * su esquina inferior-izquierda queda como punta hacia la izquierda, la
 * superior-derecha hacia la derecha, la superior-izquierda hacia arriba y la
 * inferior-derecha hacia abajo; los bordes que miran afuera son los de esa esquina.
 */
function tailPlacement(tail, offset) {
  const half = TAIL_SIZE / 2;
  switch (tail) {
    case 'right':
      return { right: -half, top: offset, borderTopWidth: BORDER, borderRightWidth: BORDER };
    case 'top':
      return { top: -half, ...(offset == null ? { alignSelf: 'center' } : { left: offset }), borderTopWidth: BORDER, borderLeftWidth: BORDER };
    case 'bottom':
      return { bottom: -half, ...(offset == null ? { alignSelf: 'center' } : { left: offset }), borderBottomWidth: BORDER, borderRightWidth: BORDER };
    default:
      return { left: -half, top: offset, borderLeftWidth: BORDER, borderBottomWidth: BORDER };
  }
}

function createStyles(theme) {
  const { colors, spacing, radius } = theme;
  return StyleSheet.create({
    wrap: { alignSelf: 'stretch' },
    bubble: {
      backgroundColor: colors.surfaceRaised,
      borderColor: colors.primary,
      borderWidth: BORDER,
      borderRadius: radius.xl,
      padding: spacing.lg,
      gap: spacing.sm,
      ...theme.elevation.lg,
    },
    tail: {
      position: 'absolute',
      width: TAIL_SIZE,
      height: TAIL_SIZE,
      backgroundColor: colors.surfaceRaised,
      borderColor: colors.primary,
      transform: [{ rotate: '45deg' }],
    },
  });
}
