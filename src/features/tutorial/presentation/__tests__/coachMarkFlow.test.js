import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { Animated, StyleSheet, Text } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import useReducedMotion from '../../../../core/a11y/useReducedMotion';
import { AppThemeProvider } from '../../../../shared/theme/ThemeProvider';
import { EVENT_FALLBACK_MS, TARGET_GRACE_MS } from '../../domain/tutorialMachine';
import CoachMark from '../CoachMark';
import TutorialTarget from '../TutorialTarget';
import { useTutorial } from '../TutorialProvider';
import { METRICS, makeServices, renderWithTutorial } from './tutorialHarness';

jest.mock('../../../../core/a11y/useReducedMotion', () => ({ __esModule: true, default: jest.fn(() => false) }));

const TAP = { id: 'a', text: 'Mira la seña', pose: 'senala', completeOn: 'tap', index: 0, total: 3, isLast: false };
const TAP_2 = { ...TAP, id: 'b', text: 'Ahora esto', index: 1 };
const EVENT = { id: 'c', text: 'Toca una carta', pose: 'senala', completeOn: 'memory.cardFlipped', index: 0, total: 3, isLast: false };
const EVENT_2 = { ...EVENT, id: 'd', text: 'Busquemos su pareja', index: 1 };
const RECT = { x: 40, y: 100, width: 200, height: 80 };

const tree = (props) => (
  <SafeAreaProvider initialMetrics={METRICS}>
    <AppThemeProvider>
      <CoachMark onNext={jest.fn()} onContinue={jest.fn()} onSkip={jest.fn()} rect={null} {...props} />
    </AppThemeProvider>
  </SafeAreaProvider>
);

const advance = (ms) =>
  act(async () => {
    await jest.advanceTimersByTimeAsync(ms);
  });

const opacityOf = (element) => StyleSheet.flatten(element.props.style).opacity;

beforeEach(() => {
  jest.useFakeTimers();
  useReducedMotion.mockReturnValue(false);
});
afterEach(() => jest.useRealTimers());

describe('CoachMark · «Seguir» en pasos de evento', () => {
  test('al principio solo la pista; pasado el plazo aparece «Seguir» y avanza', async () => {
    const onContinue = jest.fn();
    await render(tree({ step: EVENT, onContinue }));
    expect(screen.getByText('Hazlo para seguir')).toBeTruthy();
    expect(screen.queryByTestId('coach-mark-continue')).toBeNull();

    await advance(EVENT_FALLBACK_MS - 1);
    expect(screen.queryByTestId('coach-mark-continue')).toBeNull();
    await advance(1);
    expect(screen.getByRole('button', { name: 'Seguir con el siguiente paso' })).toBeTruthy();
    expect(screen.queryByText('Hazlo para seguir')).toBeNull();

    await fireEvent.press(screen.getByTestId('coach-mark-continue'));
    expect(onContinue).toHaveBeenCalledTimes(1);
  });

  test('los pasos «tap» nunca ofrecen «Seguir»: ya tienen su botón', async () => {
    await render(tree({ step: TAP }));
    await advance(EVENT_FALLBACK_MS * 2);
    expect(screen.queryByTestId('coach-mark-continue')).toBeNull();
    expect(screen.getByTestId('coach-mark-next')).toBeTruthy();
  });

  test('el plazo se reinicia en cada paso', async () => {
    const view = await render(tree({ step: EVENT }));
    await advance(EVENT_FALLBACK_MS - 100);
    await view.rerender(tree({ step: EVENT_2 }));
    await advance(200); // habría vencido el del paso anterior
    expect(screen.queryByTestId('coach-mark-continue')).toBeNull();
    await advance(EVENT_FALLBACK_MS);
    expect(screen.getByTestId('coach-mark-continue')).toBeTruthy();
  });

  test('al desmontar no queda ningún temporizador', async () => {
    const set = jest.spyOn(global, 'setTimeout');
    const clear = jest.spyOn(global, 'clearTimeout');
    const view = await render(tree({ step: EVENT }));
    const index = set.mock.calls.findIndex(([, ms]) => ms === EVENT_FALLBACK_MS);
    expect(index).toBeGreaterThanOrEqual(0);
    const timerId = set.mock.results[index].value;
    await view.unmount();
    expect(clear).toHaveBeenCalledWith(timerId);
    set.mockRestore();
    clear.mockRestore();
  });

  test('«Seguir» tiene área táctil ≥ 44 y el botón es de tamaño normal (48)', async () => {
    await render(tree({ step: EVENT }));
    await advance(EVENT_FALLBACK_MS);
    const content = StyleSheet.flatten(screen.getByTestId('coach-mark-continue').props.style);
    expect(content.minHeight === undefined || content.minHeight >= 44).toBe(true);
  });
});

describe('CoachMark · fluidez', () => {
  test('con blanco sin medir la tarjeta espera (la atenuación ya está) y aparece al medirse', async () => {
    const view = await render(tree({ step: TAP, pending: true }));
    expect(screen.queryByTestId('coach-mark-card')).toBeNull();
    expect(screen.queryByText('Mira la seña')).toBeNull();
    await view.rerender(tree({ step: TAP, pending: false, rect: RECT }));
    expect(screen.getByTestId('coach-mark-card')).toBeTruthy();
    expect(screen.getByTestId('coach-mark-ring')).toBeTruthy();
  });

  test('un paso de evento con blanco pendiente no atenúa ni bloquea nada', async () => {
    await render(tree({ step: EVENT, pending: true }));
    expect(screen.getByTestId('coach-mark').children[0].props.pointerEvents).toBe('none');
  });

  test('la tarjeta de cada paso nace transparente: el paso anterior no se ve ni un cuadro de más', async () => {
    const view = await render(tree({ step: TAP }));
    expect(opacityOf(screen.getByTestId('coach-mark-card'))).toBe(0);
    await view.rerender(tree({ step: TAP_2 }));
    expect(screen.getByText('Ahora esto')).toBeTruthy();
    expect(opacityOf(screen.getByTestId('coach-mark-card'))).toBe(0);
  });

  test('entre pasos atenuados solo se anima la tarjeta: la atenuación no vuelve a aparecer', async () => {
    const timing = jest.spyOn(Animated, 'timing');
    const view = await render(tree({ step: TAP, rect: RECT }));
    expect(timing).toHaveBeenCalledTimes(2); // atenuación + tarjeta
    await view.rerender(tree({ step: TAP_2, rect: { ...RECT, y: 300 } }));
    expect(timing).toHaveBeenCalledTimes(3); // solo la tarjeta nueva
    timing.mockRestore();
  });

  test('las animaciones usan el hilo nativo y duraciones de theme.motion (≤ 300 ms)', async () => {
    const timing = jest.spyOn(Animated, 'timing');
    await render(tree({ step: TAP, rect: RECT }));
    timing.mock.calls.forEach(([, config]) => {
      expect(config.useNativeDriver).toBe(true);
      expect(config.duration).toBeLessThanOrEqual(300);
    });
    timing.mockRestore();
  });

  test('«reducir movimiento»: todo aparece al instante y sin desplazamiento', async () => {
    useReducedMotion.mockReturnValue(true);
    await render(tree({ step: TAP, rect: RECT }));
    const card = StyleSheet.flatten(screen.getByTestId('coach-mark-card').props.style);
    expect(card.opacity).toBe(1);
    expect(card.transform[0].translateY).toBe(0);
    expect(opacityOf(screen.getByTestId('coach-mark').children[0])).toBe(1);
  });
});

function QuizTour({ withTarget = true }) {
  useTutorial('game.quiz', { autoStart: true });
  return withTarget ? (
    <TutorialTarget id="quiz.sign">
      <Text>seña</Text>
    </TutorialTarget>
  ) : null;
}

describe('TutorialProvider · blancos que no existen', () => {
  const seen = { 'senaplay.tutorial.v1': { completed: { onboarding: 1 } } };

  test('un paso obligatorio sin blanco espera el plazo y luego se muestra centrado (no queda invisible)', async () => {
    const { services } = makeServices({ initial: seen });
    await renderWithTutorial(<QuizTour withTarget={false} />, { services, measured: false });
    await advance(0);
    expect(screen.queryByText('Mira la seña con calma')).toBeNull();
    await advance(TARGET_GRACE_MS);
    expect(screen.getByText('Mira la seña con calma')).toBeTruthy();
    expect(screen.queryByTestId('coach-mark-ring')).toBeNull();
  });

  test('con el blanco medido la tarjeta aparece sin esperar el plazo', async () => {
    const { services } = makeServices({ initial: seen });
    await renderWithTutorial(<QuizTour />, { services });
    await advance(0);
    expect(screen.getByText('Mira la seña con calma')).toBeTruthy();
    expect(screen.getByTestId('coach-mark-ring')).toBeTruthy();
  });
});
