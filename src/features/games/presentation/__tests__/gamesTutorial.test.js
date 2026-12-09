import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { AppThemeProvider } from '../../../../shared/theme/ThemeProvider';
import { FeedbackProvider } from '../../../../shared/ui';
import { setTutorialEventListener } from '../../../tutorial/presentation/tutorialEvents';
import { METRICS, makeServices, renderWithTutorial } from '../../../tutorial/presentation/__tests__/tutorialHarness';
import MemoryGameScreen from '../MemoryGameScreen';
import QuickQuizGameScreen from '../QuickQuizGameScreen';

async function flush() {
  await act(async () => {
    await jest.advanceTimersByTimeAsync(0);
  });
}

// Las demás pantallas ya vieron el onboarding: solo está pendiente el guion bajo prueba.
const SEEN_ONBOARDING = { 'senaplay.tutorial.v1': { completed: { onboarding: 1 } } };
const TUTORIAL_OFF = [{ key: 'tutorial.enabled', enabled: false }];

async function mount(ui, options = {}) {
  const setup = makeServices({ initial: SEEN_ONBOARDING, ...options });
  await renderWithTutorial(<FeedbackProvider>{ui}</FeedbackProvider>, { services: setup.services });
  await flush();
  return setup;
}

beforeEach(() => jest.useFakeTimers());
afterEach(() => jest.useRealTimers());

describe('Memoria · tutorial', () => {
  test('arranca solo, resalta una carta y avanza al voltearla y al intentar una pareja', async () => {
    await mount(<MemoryGameScreen onBack={jest.fn()} />);
    expect(screen.getByText('Probemos: toca una carta')).toBeTruthy();

    await fireEvent.press(screen.getAllByLabelText('Carta boca abajo')[0]);
    expect(screen.getByText('Busquemos su pareja: seña y letra')).toBeTruthy();

    await fireEvent.press(screen.getAllByLabelText('Carta boca abajo')[0]);
    expect(screen.getByText('¡Juntos las encontramos todas!')).toBeTruthy();
  });

  test('emite memory.cardFlipped en cada carta y memory.pairAttempted al segundo giro', async () => {
    const events = [];
    const stop = setTutorialEventListener((name) => events.push(name));
    const onBack = jest.fn();
    await render(
      <SafeAreaProvider initialMetrics={METRICS}>
        <AppThemeProvider>
          <FeedbackProvider>
            <MemoryGameScreen onBack={onBack} />
          </FeedbackProvider>
        </AppThemeProvider>
      </SafeAreaProvider>,
    );
    await fireEvent.press(screen.getAllByLabelText('Carta boca abajo')[0]);
    expect(events).toEqual(['memory.cardFlipped']);
    await fireEvent.press(screen.getAllByLabelText('Carta boca abajo')[0]);
    expect(events).toEqual(['memory.cardFlipped', 'memory.cardFlipped', 'memory.pairAttempted']);
    stop();
  });

  test('con tutorial.enabled apagado no aparece nada y el juego funciona igual', async () => {
    await mount(<MemoryGameScreen onBack={jest.fn()} />, { flagRows: TUTORIAL_OFF });
    expect(screen.queryByTestId('coach-mark')).toBeNull();
    await fireEvent.press(screen.getAllByLabelText('Carta boca abajo')[0]);
        expect(screen.getAllByLabelText('Carta boca abajo')).toHaveLength(11);
  });

  test('saltar el tutorial deja el juego como estaba', async () => {
    await mount(<MemoryGameScreen onBack={jest.fn()} />);
    await fireEvent.press(screen.getByRole('button', { name: 'Saltar tutorial' }));
    expect(screen.queryByTestId('coach-mark')).toBeNull();
    await fireEvent.press(screen.getAllByLabelText('Carta boca abajo')[0]);
    expect(screen.getAllByLabelText('Carta boca abajo')).toHaveLength(11);
  });
});

// La tarjeta de ayuda es modal para el lector de pantalla: el reloj queda «oculto» pero montado.
const timeLabel = () => screen.getByLabelText(/^Quedan \d+ segundos$/, { includeHiddenElements: true }).props.accessibilityLabel;

describe('Quiz · tutorial', () => {
  async function startQuiz() {
    await fireEvent.press(screen.getByText('Comenzar'));
    await flush();
  }

  test('no arranca en la bienvenida: solo al comenzar la ronda', async () => {
    await mount(<QuickQuizGameScreen onBack={jest.fn()} />);
    expect(screen.queryByTestId('coach-mark')).toBeNull();
    await startQuiz();
    expect(screen.getByText('Mira la seña con calma')).toBeTruthy();
  });

  test('el reloj se detiene mientras hay una tarjeta de ayuda y sigue al saltarla', async () => {
    await mount(<QuickQuizGameScreen onBack={jest.fn()} />);
    await startQuiz();
    const before = timeLabel();

    await act(async () => {
      await jest.advanceTimersByTimeAsync(5000);
    });
    expect(timeLabel()).toBe(before);

    await fireEvent.press(screen.getByRole('button', { name: 'Saltar tutorial' }));
    await act(async () => {
      await jest.advanceTimersByTimeAsync(2100);
    });
    expect(timeLabel()).not.toBe(before);
  });

  test('avanza «Mira la seña» → «Elige…» y responder emite quiz.answered', async () => {
    const setup = await mount(<QuickQuizGameScreen onBack={jest.fn()} />);
    await startQuiz();
    await fireEvent.press(screen.getByText('Siguiente'));
    expect(screen.getByText('Elige antes que se acabe la barra. ¡Tú puedes!')).toBeTruthy();
    await fireEvent.press(screen.getByLabelText('Letra A'));
    await flush();
    expect(screen.queryByTestId('coach-mark')).toBeNull();
    expect(setup.storage.data.get('senaplay.tutorial.v1').completed['game.quiz']).toBe(1);
  });

  test('con tutorial.enabled apagado el reloj corre normal', async () => {
    await mount(<QuickQuizGameScreen onBack={jest.fn()} />, { flagRows: TUTORIAL_OFF });
    await startQuiz();
    expect(screen.queryByTestId('coach-mark')).toBeNull();
    const before = timeLabel();
    await act(async () => {
      await jest.advanceTimersByTimeAsync(2100);
    });
    expect(timeLabel()).not.toBe(before);
  });
});

const HELP = 'Ver la guía de esta pantalla';
const WATCHED = { 'senaplay.tutorial.v1': { completed: { onboarding: 1, 'game.memory': 1, 'game.quiz': 1 } } };

describe('Juegos · botón «?» de la cabecera', () => {
  test('Memoria: repite la guía ya vista', async () => {
    await mount(<MemoryGameScreen onBack={jest.fn()} />, { initial: WATCHED });
    expect(screen.queryByTestId('coach-mark')).toBeNull();
    await fireEvent.press(screen.getByLabelText(HELP));
    expect(screen.getByText('Probemos: toca una carta')).toBeTruthy();
  });

  test('Memoria: con tutorial.enabled apagado no hay botón', async () => {
    await mount(<MemoryGameScreen onBack={jest.fn()} />, { initial: WATCHED, flagRows: TUTORIAL_OFF });
    expect(screen.queryByLabelText(HELP)).toBeNull();
  });

  test('Quiz: el botón aparece al comenzar la ronda y repite la guía', async () => {
    await mount(<QuickQuizGameScreen onBack={jest.fn()} />, { initial: WATCHED });
    expect(screen.queryByLabelText(HELP)).toBeNull();
    await fireEvent.press(screen.getByText('Comenzar'));
    await flush();
    await fireEvent.press(screen.getByLabelText(HELP));
    expect(screen.getByText('Mira la seña con calma')).toBeTruthy();
  });
});
