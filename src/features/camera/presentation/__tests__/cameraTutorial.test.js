import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { AppThemeProvider } from '../../../../shared/theme/ThemeProvider';
import { setTutorialEventListener } from '../../../tutorial/presentation/tutorialEvents';
import { EVENT_FALLBACK_MS, TARGET_GRACE_MS } from '../../../tutorial/domain/tutorialMachine';
import { METRICS, makeServices, renderWithTutorial } from '../../../tutorial/presentation/__tests__/tutorialHarness';
import CameraTranslationScreen from '../CameraTranslationScreen';
import DynamicSignMonitorScreen from '../DynamicSignMonitorScreen';
import SignPracticeScreen from '../SignPracticeScreen';
import SpellingGameScreen from '../SpellingGameScreen';

// Sin dispositivo: el permiso se controla desde cada test y el visor es una vista
// que deja capturar `onMessage` (así se simulan los mensajes del WebView).
let mockPermission = { granted: true, canAskAgain: true };
let mockOnMessage = null;
jest.mock('expo-camera', () => ({ useCameraPermissions: () => [mockPermission, jest.fn()] }));
jest.mock('react-native-webview', () => {
  const { View } = require('react-native');
  return {
    WebView: (props) => {
      mockOnMessage = props.onMessage;
      return <View testID="webview" />;
    },
  };
});

const sendFromViewer = (message) => act(async () => mockOnMessage({ nativeEvent: { data: JSON.stringify(message) } }));

const HAND = { tipo: 'landmarks', landmarks: [[0.1, 0.2, 0.3]] };
const SEEN = { 'senaplay.tutorial.v1': { completed: { onboarding: 1 } } };

async function flush() {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
}

async function tapNext() {
  await fireEvent.press(screen.getByTestId('coach-mark-next'));
}

async function mount(ui, options = {}) {
  const setup = makeServices({ initial: SEEN, ...options });
  await renderWithTutorial(ui, { services: setup.services });
  await flush();
  return setup;
}

beforeEach(() => {
  mockPermission = { granted: true, canAskAgain: true };
  mockOnMessage = null;
  global.fetch = jest.fn(() => Promise.reject(new Error('sin red')));
});

describe('Práctica · tutorial', () => {
  test('espera la mano sin tapar el visor y avanza al llegar landmarks con mano', async () => {
    await mount(<SignPracticeScreen onBack={jest.fn()} />);
    expect(screen.getByText('Pon tu mano frente a la cámara: ¡practiquemos!')).toBeTruthy();
    // Paso de evento sin blanco: no atenúa el visor.
    expect(screen.getByTestId('coach-mark').props.pointerEvents).toBe('box-none');

    await sendFromViewer({ tipo: 'landmarks', landmarks: [] }); // sin mano: no avanza
    expect(screen.getByText('Pon tu mano frente a la cámara: ¡practiquemos!')).toBeTruthy();

    await sendFromViewer(HAND);
    expect(screen.getByText('Aquí sale lo que la IA ve en tu mano')).toBeTruthy();
  });

  test('sin permiso de cámara el tutorial no arranca', async () => {
    mockPermission = { granted: false, canAskAgain: true };
    await mount(<SignPracticeScreen onBack={jest.fn()} />);
    expect(screen.queryByTestId('coach-mark')).toBeNull();
  });

  test('con tutorial.enabled apagado la práctica funciona igual', async () => {
    await mount(<SignPracticeScreen onBack={jest.fn()} />, { flagRows: [{ key: 'tutorial.enabled', enabled: false }] });
    expect(screen.queryByTestId('coach-mark')).toBeNull();
    await fireEvent.press(screen.getByRole('tab', { name: 'Modo Práctica guiada' }));
    expect(screen.getByRole('tab', { name: 'Modo Práctica guiada', selected: true })).toBeTruthy();
  });
});

describe('Eventos de las pantallas de cámara (sin provider)', () => {
  let events;
  let stop;
  beforeEach(() => {
    events = [];
    stop = setTutorialEventListener((name) => events.push(name));
  });
  afterEach(() => stop());

  async function renderPlain(Screen) {
    await render(
      <SafeAreaProvider initialMetrics={METRICS}>
        <AppThemeProvider>
          <Screen onBack={jest.fn()} />
        </AppThemeProvider>
      </SafeAreaProvider>,
    );
  }

  test('práctica emite practice.handDetected solo con mano y no más de una vez por segundo', async () => {
    await renderPlain(SignPracticeScreen);
    await sendFromViewer({ tipo: 'landmarks', landmarks: [] });
    expect(events).toEqual([]);
    await sendFromViewer(HAND);
    await sendFromViewer(HAND);
    expect(events).toEqual(['practice.handDetected']);
  });

  test('práctica emite practice.guided al elegir la práctica guiada y practice.signChanged al cambiar de seña', async () => {
    await renderPlain(SignPracticeScreen);
    await fireEvent.press(screen.getByRole('tab', { name: 'Modo Libre' }));
    expect(events).toEqual([]); // volver a libre no cuenta
    await fireEvent.press(screen.getByRole('tab', { name: 'Modo Práctica guiada' }));
    await fireEvent.press(screen.getByLabelText('Seña siguiente'));
    expect(events).toEqual(['practice.guided', 'practice.signChanged']);
  });

  test('monitor dinámico emite dynamic.recorded al llegar video-grabado y también si la grabación falla', async () => {
    await renderPlain(DynamicSignMonitorScreen);
    await sendFromViewer({ tipo: 'video-grabado', datosBase64: 'AAAA', mime: 'video/webm' });
    expect(events).toEqual(['dynamic.recorded']);
    await sendFromViewer({ tipo: 'error-grabacion', mensaje: 'no soportada en este dispositivo' });
    expect(events).toEqual(['dynamic.recorded', 'dynamic.recorded']);
  });

  test('deletreo emite spelling.letterTried al mostrar la mano, acierte o no la IA', async () => {
    global.fetch = jest.fn(() => Promise.resolve({ ok: true, json: async () => ({ 'seña': 'Z', confianza: 0.2 }) }));
    await renderPlain(SpellingGameScreen);
    await sendFromViewer({ tipo: 'landmarks', landmarks: [] });
    expect(events).toEqual([]);
    await sendFromViewer(HAND);
    await flush();
    expect(events).toEqual(['spelling.letterTried']);
  });

  test('deletreo: el intento cuenta aunque el servidor de IA no responda', async () => {
    await renderPlain(SpellingGameScreen);
    await sendFromViewer(HAND);
    await flush();
    expect(events).toEqual(['spelling.letterTried']);
  });

  test('traducción emite translation.handSeen con la mano y translation.erased al tocar Borrar', async () => {
    await renderPlain(CameraTranslationScreen);
    await sendFromViewer(HAND);
    await fireEvent.press(screen.getByLabelText('Borrar la última letra'));
    expect(events).toEqual(['translation.handSeen', 'translation.erased']);
  });
});

describe('Pantallas de cámara · tutorial montado', () => {
  test('traducción: una letra estática confirmada avanza el tutorial sin actualizarlo durante el render', async () => {
    const consoleError = jest.spyOn(console, 'error').mockImplementation(() => {});
    global.fetch = jest.fn(() => Promise.resolve({ ok: true, json: async () => ({ 'seña': 'A', confianza: 0.99 }) }));
    await mount(<CameraTranslationScreen onBack={jest.fn()} />);
    expect(screen.getByText('Haz una seña frente a la cámara. ¡Miro contigo!')).toBeTruthy();
    for (let i = 0; i < 6; i += 1) {
      await sendFromViewer(HAND);
      await flush();
    }
    expect(screen.getByText('Aquí va saliendo el texto que lee la IA')).toBeTruthy();
    const renderWarnings = consoleError.mock.calls.filter(([message]) => String(message).includes('while rendering a different component'));
    consoleError.mockRestore();
    expect(renderWarnings).toEqual([]);
  });

  test('traducción: el paso de borrar deja Borrar usable y avanza al usarlo', async () => {
    await mount(<CameraTranslationScreen onBack={jest.fn()} />);
    await sendFromViewer(HAND);
    await tapNext();
    expect(screen.getByText('Toca Borrar para quitar la última letra')).toBeTruthy();
    await fireEvent.press(screen.getByLabelText('Borrar la última letra'));
    expect(screen.getByText('Pausar, Espacio y Limpiar: úsalos cuando quieras')).toBeTruthy();
  });
});

// Cada guion de cámara se puede terminar de dos maneras: haciendo lo que pide Gesti y, si la
// IA, el servidor o la cámara no cooperan, con el botón «Seguir» que ofrecen los pasos de evento.
describe('Guiones de cámara · completos haciendo las acciones y con «Seguir»', () => {
  const STORED = 'senaplay.tutorial.v1';

  async function advance(ms) {
    await act(async () => {
      await jest.advanceTimersByTimeAsync(ms);
    });
  }

  async function tapNextStep() {
    await fireEvent.press(screen.getByTestId('coach-mark-next'));
  }

  async function useContinue() {
    expect(screen.queryByTestId('coach-mark-continue')).toBeNull();
    await advance(EVENT_FALLBACK_MS);
    await fireEvent.press(screen.getByTestId('coach-mark-continue'));
  }

  async function mountFake(ui) {
    const setup = makeServices({ initial: SEEN });
    await renderWithTutorial(ui, { services: setup.services });
    await advance(0);
    return setup;
  }

  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  const done = (setup, id) => {
    expect(screen.queryByTestId('coach-mark')).toBeNull();
    expect(setup.storage.data.get(STORED).completed[id]).toBe(2);
  };

  test('práctica: haciendo las acciones', async () => {
    const setup = await mountFake(<SignPracticeScreen onBack={jest.fn()} />);
    await sendFromViewer(HAND);
    await tapNextStep(); // banner
    await fireEvent.press(screen.getByRole('tab', { name: 'Modo Práctica guiada' }));
    expect(screen.getByText('Con las flechas cambias la seña a copiar')).toBeTruthy();
    await fireEvent.press(screen.getByLabelText('Seña siguiente'));
    expect(screen.getByText('Al acertar verás un ✓. ¡Lo logramos!')).toBeTruthy();
    await tapNextStep();
    await advance(0);
    done(setup, 'game.practice');
  });

  test('práctica: solo con «Seguir»; la seña a copiar se omite si quedó en modo libre', async () => {
    const setup = await mountFake(<SignPracticeScreen onBack={jest.fn()} />);
    await useContinue(); // mano
    await tapNextStep(); // banner
    await useContinue(); // modos (sigue en libre: no hay selector de señas)
    // El paso de las flechas no tiene blanco: no se muestra y se omite pasado el plazo.
    expect(screen.queryByText('Con las flechas cambias la seña a copiar')).toBeNull();
    await advance(TARGET_GRACE_MS);
    expect(screen.getByText('Al acertar verás un ✓. ¡Lo logramos!')).toBeTruthy();
    await tapNextStep();
    await advance(0);
    done(setup, 'game.practice');
  });

  test('deletreo: haciendo las acciones (la IA no acierta la letra y da igual)', async () => {
    global.fetch = jest.fn(() => Promise.resolve({ ok: true, json: async () => ({ 'seña': 'Z', confianza: 0.2 }) }));
    const setup = await mountFake(<SpellingGameScreen onBack={jest.fn()} />);
    await tapNextStep(); // palabra
    await tapNextStep(); // guía
    await sendFromViewer(HAND); // intento
    expect(screen.getByText('¿Te enredaste? Reiniciar vuelve a la primera letra')).toBeTruthy();
    await tapNextStep();
    await advance(0);
    done(setup, 'game.spelling');
  });

  test('deletreo: solo con «Seguir»', async () => {
    const setup = await mountFake(<SpellingGameScreen onBack={jest.fn()} />);
    await tapNextStep();
    await tapNextStep();
    await useContinue();
    await tapNextStep();
    await advance(0);
    done(setup, 'game.spelling');
  });

  test('traducción: haciendo las acciones', async () => {
    const setup = await mountFake(<CameraTranslationScreen onBack={jest.fn()} />);
    await sendFromViewer(HAND);
    await tapNextStep(); // texto
    await fireEvent.press(screen.getByLabelText('Borrar la última letra'));
    await tapNextStep(); // controles
    await advance(0);
    done(setup, 'game.cameraTranslation');
  });

  test('traducción: solo con «Seguir»', async () => {
    const setup = await mountFake(<CameraTranslationScreen onBack={jest.fn()} />);
    await useContinue();
    await tapNextStep();
    await useContinue();
    await tapNextStep();
    await advance(0);
    done(setup, 'game.cameraTranslation');
  });

  test('monitor dinámico: grabar avanza aunque el clip llegue o la grabación falle', async () => {
    const setup = await mountFake(<DynamicSignMonitorScreen onBack={jest.fn()} />);
    await tapNextStep(); // señas
    await sendFromViewer({ tipo: 'error-grabacion', mensaje: 'no soportada en este dispositivo' });
    expect(screen.getByText('Aquí sale lo que la IA entendió, con su porcentaje')).toBeTruthy();
    await tapNextStep();
    await tapNextStep(); // otra vez
    await advance(0);
    done(setup, 'game.dynamicMonitor');
  });

  test('monitor dinámico: solo con «Seguir»', async () => {
    const setup = await mountFake(<DynamicSignMonitorScreen onBack={jest.fn()} />);
    await tapNextStep();
    await useContinue();
    await tapNextStep();
    await tapNextStep();
    await advance(0);
    done(setup, 'game.dynamicMonitor');
  });
});

describe('Juegos con cámara · botón «?»', () => {
  const HELP = 'Ver la guía de esta pantalla';
  const WATCHED = {
    'senaplay.tutorial.v1': {
      completed: { onboarding: 1, 'game.practice': 2, 'game.spelling': 2, 'game.cameraTranslation': 2, 'game.dynamicMonitor': 2 },
    },
  };
  const GAMES = [
    ['Práctica', () => <SignPracticeScreen onBack={jest.fn()} />, 'Pon tu mano frente a la cámara: ¡practiquemos!'],
    ['Deletreo', () => <SpellingGameScreen onBack={jest.fn()} />, 'Esta es la palabra: la armamos letra por letra'],
    ['Traducción', () => <CameraTranslationScreen onBack={jest.fn()} />, 'Haz una seña frente a la cámara. ¡Miro contigo!'],
    ['Señas dinámicas', () => <DynamicSignMonitorScreen onBack={jest.fn()} />, 'Estas son las señas que la IA conoce. ¡Pruébalas!'],
  ];

  test.each(GAMES)('%s: repite la guía desde la cabecera', async (_name, ui, firstText) => {
    await mount(ui(), { initial: WATCHED });
    expect(screen.queryByTestId('coach-mark')).toBeNull();
    await fireEvent.press(screen.getByLabelText(HELP));
    expect(screen.getByText(firstText)).toBeTruthy();
  });

  test.each(GAMES)('%s: sin permiso de cámara no hay botón', async (_name, ui) => {
    mockPermission = { granted: false, canAskAgain: true };
    await mount(ui(), { initial: WATCHED });
    expect(screen.queryByLabelText(HELP)).toBeNull();
  });

  test('con tutorial.enabled apagado no hay botón', async () => {
    await mount(<SignPracticeScreen onBack={jest.fn()} />, { initial: WATCHED, flagRows: [{ key: 'tutorial.enabled', enabled: false }] });
    expect(screen.queryByLabelText(HELP)).toBeNull();
  });
});
