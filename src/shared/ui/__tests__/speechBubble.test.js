import AsyncStorage from '@react-native-async-storage/async-storage';
import { render, screen, waitFor } from '@testing-library/react-native';
import { StyleSheet, Text } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { AppThemeProvider } from '../../theme/ThemeProvider';
import { darkColors, lightColors } from '../../theme/tokens/colors';
import { SpeechBubble } from '..';

const metrics = { frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } };

function renderBubble(props) {
  return render(
    <SafeAreaProvider initialMetrics={metrics}>
      <AppThemeProvider>
        <SpeechBubble testID="b" {...props}>
          <Text>Hola, soy Gesti</Text>
        </SpeechBubble>
      </AppThemeProvider>
    </SafeAreaProvider>,
  );
}

const tailStyle = () => StyleSheet.flatten(screen.getByTestId('b-tail', { includeHiddenElements: true }).props.style);

describe('SpeechBubble', () => {
  beforeEach(async () => {
    await AsyncStorage.clear();
  });

  test('muestra su contenido y la colita sale por el lado pedido', async () => {
    await renderBubble({ tail: 'left' });
    expect(screen.getByText('Hola, soy Gesti')).toBeTruthy();
    expect(tailStyle()).toEqual(expect.objectContaining({ left: -8, borderLeftWidth: 2, borderBottomWidth: 2 }));
    expect(tailStyle().right).toBeUndefined();
    expect(tailStyle().transform).toEqual([{ rotate: '45deg' }]);
  });

  test.each([
    ['right', undefined, { right: -8, borderTopWidth: 2, borderRightWidth: 2 }],
    ['top', undefined, { top: -8, alignSelf: 'center', borderTopWidth: 2, borderLeftWidth: 2 }],
    ['bottom', 30, { bottom: -8, left: 30, borderBottomWidth: 2, borderRightWidth: 2 }],
  ])('colita %s: solo se pintan los dos bordes que miran afuera', async (tail, tailOffset, esperado) => {
    await renderBubble({ tail, tailOffset });
    expect(tailStyle()).toEqual(expect.objectContaining(esperado));
    if (tail === 'right') {
      expect(tailStyle().left).toBeUndefined();
      expect(tailStyle().borderLeftWidth).toBeUndefined();
    }
  });

  test('sin colita no dibuja nada extra', async () => {
    await renderBubble({ tail: 'none' });
    expect(screen.queryByTestId('b-tail', { includeHiddenElements: true })).toBeNull();
    expect(screen.getByText('Hola, soy Gesti')).toBeTruthy();
  });

  test('la colita es decorativa para el lector de pantalla y no recibe toques', async () => {
    await renderBubble({ tail: 'left' });
    const node = screen.getByTestId('b-tail', { includeHiddenElements: true });
    expect(node.props.importantForAccessibility).toBe('no-hide-descendants');
    expect(node.props.pointerEvents).toBe('none');
  });

  test('tema claro: borde y colita en el violeta de marca sobre la superficie elevada', async () => {
    await renderBubble({ tail: 'left' });
    expect(tailStyle()).toEqual(expect.objectContaining({ borderColor: lightColors.primary, backgroundColor: lightColors.surfaceRaised }));
    expect(lightColors.primary).toBe('#8F1EAE');
  });

  test('tema oscuro: toma el equivalente del tema (dorado) y la superficie oscura', async () => {
    await AsyncStorage.setItem('senaplay.theme.mode.v1', 'dark');
    await renderBubble({ tail: 'left' });
    await waitFor(() => expect(tailStyle().borderColor).toBe(darkColors.primary));
    expect(tailStyle().backgroundColor).toBe(darkColors.surfaceRaised);
  });
});
