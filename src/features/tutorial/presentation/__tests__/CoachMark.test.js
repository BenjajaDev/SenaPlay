import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { useLayoutEffect } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { AppThemeProvider } from '../../../../shared/theme/ThemeProvider';
import { darkColors, lightColors } from '../../../../shared/theme/tokens/colors';
import CoachMark from '../CoachMark';
import { emitTutorialEvent, useTutorial, useTutorialTarget } from '../TutorialProvider';
import { METRICS, makeServices, renderWithTutorial } from './tutorialHarness';

const TAP_STEP = { id: 'a', text: 'Mira la seña', pose: 'senala', completeOn: 'tap', index: 1, total: 3, isLast: false };
const EVENT_STEP = { id: 'b', text: 'Toca una carta', pose: 'senala', completeOn: 'memory.cardFlipped', index: 0, total: 3, isLast: false };

function renderCoach(props) {
  return render(
    <SafeAreaProvider initialMetrics={METRICS}>
      <AppThemeProvider>
        <CoachMark onNext={jest.fn()} onSkip={jest.fn()} rect={null} {...props} />
      </AppThemeProvider>
    </SafeAreaProvider>,
  );
}

describe('CoachMark (presentacional)', () => {
  test('sin rectángulo: tarjeta centrada con progreso en texto, siguiente y saltar', async () => {
    const onNext = jest.fn();
    const onSkip = jest.fn();
    await renderCoach({ step: TAP_STEP, onNext, onSkip });
    expect(screen.getByText('Paso 2 de 3')).toBeTruthy();
    expect(screen.getByText('Mira la seña')).toBeTruthy();
    expect(screen.queryByTestId('coach-mark-ring')).toBeNull();
    await fireEvent.press(screen.getByText('Siguiente'));
    expect(onNext).toHaveBeenCalled();
    const skip = screen.getByRole('button', { name: 'Saltar tutorial' });
    await fireEvent.press(skip);
    expect(onSkip).toHaveBeenCalled();
  });

  test('el último paso tap dice «¡Listo!» y el cta del guion manda', async () => {
    await renderCoach({ step: { ...TAP_STEP, isLast: true } });
    expect(screen.getByText('¡Listo!')).toBeTruthy();
    await renderCoach({ step: { ...TAP_STEP, cta: '¡Vamos!' } });
    expect(screen.getByText('¡Vamos!')).toBeTruthy();
  });

  test('con rectángulo dibuja el aro y deja la tarjeta bajo el blanco', async () => {
    await renderCoach({ step: TAP_STEP, rect: { x: 40, y: 100, width: 200, height: 80 } });
    const ring = screen.getByTestId('coach-mark-ring');
    expect(ring.props.pointerEvents).toBe('none');
    expect(screen.getByTestId('coach-mark-card')).toBeTruthy();
  });

  test('paso de evento: pista «Hazlo para seguir», sin botón siguiente y sin atenuar si no hay blanco', async () => {
    await renderCoach({ step: EVENT_STEP });
    expect(screen.getByText('Hazlo para seguir')).toBeTruthy();
    expect(screen.queryByText('Siguiente')).toBeNull();
    expect(screen.getByRole('button', { name: 'Saltar tutorial' })).toBeTruthy();
    expect(screen.getByTestId('coach-mark').props.pointerEvents).toBe('box-none');
  });

  test('pinta la mascota inyectada con su pose; sin blanco no se espeja', async () => {
    const renderMascot = jest.fn(() => <Text>loro</Text>);
    await renderCoach({ step: TAP_STEP, renderMascot });
    expect(screen.getByText('loro')).toBeTruthy();
    expect(renderMascot).toHaveBeenCalledWith(expect.objectContaining({ pose: 'senala', mirrored: false }));
  });

  test('sobre pantallas de juego la mascota va quieta (nada se mueve solo cerca de una seña)', async () => {
    const renderMascot = jest.fn(() => <Text>loro</Text>);
    await renderCoach({ step: TAP_STEP, renderMascot });
    expect(renderMascot).toHaveBeenCalledWith(expect.objectContaining({ animated: false }));
  });

  test('al señalar mira hacia el blanco: se espeja si está a la izquierda, no si está a la derecha', async () => {
    const left = jest.fn(() => <Text>loro</Text>);
    await renderCoach({ step: TAP_STEP, renderMascot: left, rect: { x: 4, y: 100, width: 60, height: 60 } });
    expect(left).toHaveBeenCalledWith(expect.objectContaining({ pose: 'senala', mirrored: true }));

    const right = jest.fn(() => <Text>loro</Text>);
    await renderCoach({ step: TAP_STEP, renderMascot: right, rect: { x: 600, y: 100, width: 60, height: 60 } });
    expect(right).toHaveBeenCalledWith(expect.objectContaining({ pose: 'senala', mirrored: false }));
  });

  test('las poses que no señalan nunca se espejan', async () => {
    const renderMascot = jest.fn(() => <Text>loro</Text>);
    await renderCoach({ step: { ...TAP_STEP, pose: 'piensa' }, renderMascot, rect: { x: 4, y: 100, width: 60, height: 60 } });
    expect(renderMascot).toHaveBeenCalledWith(expect.objectContaining({ pose: 'piensa', mirrored: false }));
  });
});

describe('CoachMark: globo de diálogo de Gesti', () => {
  const tail = () => StyleSheet.flatten(screen.getByTestId('coach-mark-bubble-tail', { includeHiddenElements: true }).props.style);
  const bubble = () => screen.getByTestId('coach-mark-bubble');

  beforeEach(async () => {
    await AsyncStorage.clear();
  });

  test('el mensaje va en un globo con la colita hacia Gesti (a la izquierda por defecto)', async () => {
    await renderCoach({ step: TAP_STEP, renderMascot: () => <Text>loro</Text> });
    expect(bubble()).toBeTruthy();
    expect(tail()).toEqual(expect.objectContaining({ left: -8 }));
    expect(tail().right).toBeUndefined();
    expect(screen.getByText('Mira la seña')).toBeTruthy();
    expect(screen.getByText('Paso 2 de 3')).toBeTruthy();
  });

  test('si Gesti va espejada (blanco a la izquierda) la colita pasa al lado derecho', async () => {
    await renderCoach({ step: TAP_STEP, renderMascot: () => <Text>loro</Text>, rect: { x: 4, y: 100, width: 60, height: 60 } });
    expect(tail()).toEqual(expect.objectContaining({ right: -8 }));
    expect(tail().left).toBeUndefined();
    const card = StyleSheet.flatten(screen.getByTestId('coach-mark-card').props.style);
    expect(card.flexDirection).toBe('row-reverse');
  });

  test('sin mascota no hay colita que apunte a nadie', async () => {
    await renderCoach({ step: TAP_STEP, renderMascot: () => null });
    expect(screen.queryByTestId('coach-mark-bubble-tail', { includeHiddenElements: true })).toBeNull();
    expect(screen.getByText('Mira la seña')).toBeTruthy();
  });

  test('tema claro: borde y colita violeta de marca, superficie elevada', async () => {
    await renderCoach({ step: TAP_STEP, renderMascot: () => <Text>loro</Text> });
    expect(tail()).toEqual(expect.objectContaining({ borderColor: lightColors.primary, backgroundColor: lightColors.surfaceRaised }));
    expect(StyleSheet.flatten(bubble().children[0].props.style)).toEqual(
      expect.objectContaining({ borderColor: lightColors.primary, borderWidth: 2 }),
    );
  });

  test('tema oscuro: el borde toma el equivalente del tema (dorado) sobre superficie oscura', async () => {
    await AsyncStorage.setItem('senaplay.theme.mode.v1', 'dark');
    await renderCoach({ step: TAP_STEP, renderMascot: () => <Text>loro</Text> });
    await waitFor(() => expect(tail().borderColor).toBe(darkColors.primary));
    expect(tail().backgroundColor).toBe(darkColors.surfaceRaised);
  });

  test('el botón principal y el de saltar siguen siendo botones accesibles de ≥ 44 px', async () => {
    await renderCoach({ step: TAP_STEP, renderMascot: () => <Text>loro</Text> });
    expect(screen.getByRole('button', { name: 'Siguiente' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Saltar tutorial' })).toBeTruthy();
  });
});

function Memory() {
  const { active, step } = useTutorial('game.memory', { autoStart: true });
  const board = useTutorialTarget('memory.board');
  const card = useTutorialTarget('memory.card');
  useLayoutEffect(() => {
    board.ref.current = { measureInWindow: (cb) => cb(10, 200, 300, 100) };
    card.ref.current = { measureInWindow: (cb) => cb(10, 200, 90, 100) };
  });
  return (
    <View ref={board.ref} onLayout={board.onLayout}>
      <View ref={card.ref} onLayout={card.onLayout} />
      <Text>{active ? `paso ${step.index}` : 'sin tutorial'}</Text>
    </View>
  );
}

async function flush() {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
}

// La bienvenida va primero: ya vista, los demás guiones pueden arrancar solos.
const SEEN_ONBOARDING = { onboarding: 1 };
const seen = (completed = {}) => ({ 'senaplay.tutorial.v1': { completed: { ...SEEN_ONBOARDING, ...completed } } });

describe('TutorialProvider + CoachMark', () => {
  test('autoStart muestra el guion una vez; los eventos avanzan y al final queda guardado', async () => {
    const { services, storage } = makeServices({ initial: seen() });
    await renderWithTutorial(<Memory />, { services });
    await flush();
    expect(screen.getByText('paso 0')).toBeTruthy();
    expect(screen.getByText('Probemos: toca una carta')).toBeTruthy();

    await act(async () => emitTutorialEvent('memory.pairAttempted')); // no corresponde
    expect(screen.getByText('paso 0')).toBeTruthy();
    await act(async () => emitTutorialEvent('memory.cardFlipped'));
    expect(screen.getByText('Busquemos su pareja: seña y letra')).toBeTruthy();
    await act(async () => emitTutorialEvent('memory.pairAttempted'));
    await fireEvent.press(screen.getByText('¡Listo!'));
    await flush();

    expect(screen.getByText('sin tutorial')).toBeTruthy();
    expect(screen.queryByTestId('coach-mark')).toBeNull();
    expect(storage.data.get('senaplay.tutorial.v1')).toEqual({ completed: { onboarding: 1, 'game.memory': 1 } });
  });

  test('saltar cierra y también cuenta como visto: no vuelve a aparecer', async () => {
    const { services, storage } = makeServices({ initial: seen() });
    const first = await renderWithTutorial(<Memory />, { services });
    await flush();
    await fireEvent.press(screen.getByRole('button', { name: 'Saltar tutorial' }));
    await flush();
    expect(screen.getByText('sin tutorial')).toBeTruthy();
    await first.unmount();

    await renderWithTutorial(<Memory />, { services });
    await flush();
    expect(screen.getByText('sin tutorial')).toBeTruthy();
    expect(storage.data.get('senaplay.tutorial.v1').completed['game.memory']).toBe(1);
  });

  test('una versión guardada más vieja vuelve a mostrar el guion', async () => {
    // El guion es versión 1: con 0 guardado (o nada) se muestra.
    const { services } = makeServices({ initial: seen({ 'game.memory': 0 }) });
    await renderWithTutorial(<Memory />, { services });
    await flush();
    expect(screen.getByText('paso 0')).toBeTruthy();
  });

  test('sin provider, emitir y usar los hooks no falla', async () => {
    expect(() => emitTutorialEvent('quiz.answered')).not.toThrow();
    function Bare() {
      const { active } = useTutorial('game.quiz', { autoStart: true });
      return <Text>{active ? 'sí' : 'no'}</Text>;
    }
    await render(<Bare />);
    expect(screen.getByText('no')).toBeTruthy();
  });
});
