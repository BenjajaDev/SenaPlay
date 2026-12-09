import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { AppThemeProvider } from '../../../../shared/theme/ThemeProvider';
import { setTutorialEventListener } from '../../../tutorial/presentation/tutorialEvents';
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
    expect(screen.getByText('En Práctica guiada copiemos la mano guía')).toBeTruthy();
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

  test('monitor dinámico emite dynamic.recorded cuando llega video-grabado', async () => {
    await renderPlain(DynamicSignMonitorScreen);
    await sendFromViewer({ tipo: 'video-grabado', datosBase64: 'AAAA', mime: 'video/webm' });
    expect(events).toEqual(['dynamic.recorded']);
  });

  test('deletreo emite spelling.letterAccepted al aceptar la letra pedida', async () => {
    // La IA responde la letra que se pide (la primera de la primera palabra).
    const { PALABRAS } = require('../../data/practiceSigns');
    global.fetch = jest.fn(() =>
      Promise.resolve({ ok: true, json: async () => ({ 'seña': PALABRAS[0][0], confianza: 0.99 }) }),
    );
    await renderPlain(SpellingGameScreen);
    await sendFromViewer(HAND);
    await flush();
    expect(events).toContain('spelling.letterAccepted');
  });

  test('traducción emite translation.detected al resolverse una seña con movimiento', async () => {
    await renderPlain(CameraTranslationScreen);
    await sendFromViewer({ tipo: 'sena-dinamica', sena: 'J' });
    expect(events).toEqual(['translation.detected']);
  });
});

describe('Pantallas de cámara · tutorial montado', () => {
  test('traducción: una letra estática confirmada avanza el tutorial sin actualizarlo durante el render', async () => {
    const consoleError = jest.spyOn(console, 'error').mockImplementation(() => {});
    global.fetch = jest.fn(() => Promise.resolve({ ok: true, json: async () => ({ 'seña': 'A', confianza: 0.99 }) }));
    await mount(<CameraTranslationScreen onBack={jest.fn()} />);
    expect(screen.getByText('Practica señas: el texto sale aquí')).toBeTruthy();
    for (let i = 0; i < 6; i += 1) {
      await sendFromViewer(HAND);
      await flush();
    }
    expect(screen.getByText('¿Lo intentamos de nuevo? Toca Borrar')).toBeTruthy();
    const renderWarnings = consoleError.mock.calls.filter(([message]) => String(message).includes('while rendering a different component'));
    consoleError.mockRestore();
    expect(renderWarnings).toEqual([]);
  });

  test('traducción: el paso de borrar resalta el botón y deja Borrar usable', async () => {
    await mount(<CameraTranslationScreen onBack={jest.fn()} />);
    expect(screen.getByText('Practica señas: el texto sale aquí')).toBeTruthy();
    await sendFromViewer({ tipo: 'sena-dinamica', sena: 'J' });
    expect(screen.getByText('¿Lo intentamos de nuevo? Toca Borrar')).toBeTruthy();
  });

  test('monitor dinámico: grabar avanza el tutorial', async () => {
    await mount(<DynamicSignMonitorScreen onBack={jest.fn()} />);
    await fireEvent.press(screen.getByText('Siguiente'));
    expect(screen.getByText('Toca grabar y practica la seña')).toBeTruthy();
    await sendFromViewer({ tipo: 'video-grabado', datosBase64: 'AAAA', mime: 'video/webm' });
    expect(screen.getByText('Puede fallar: yo también me confundo. ¡Otra vez!')).toBeTruthy();
  });
});

describe('Juegos con cámara · botón «?»', () => {
  const HELP = 'Ver la guía de esta pantalla';
  const WATCHED = {
    'senaplay.tutorial.v1': {
      completed: { onboarding: 1, 'game.practice': 1, 'game.spelling': 1, 'game.cameraTranslation': 1, 'game.dynamicMonitor': 1 },
    },
  };
  const GAMES = [
    ['Práctica', () => <SignPracticeScreen onBack={jest.fn()} />, 'Pon tu mano frente a la cámara: ¡practiquemos!'],
    ['Deletreo', () => <SpellingGameScreen onBack={jest.fn()} />, 'Miremos la palabra'],
    ['Traducción', () => <CameraTranslationScreen onBack={jest.fn()} />, 'Practica señas: el texto sale aquí'],
    ['Señas dinámicas', () => <DynamicSignMonitorScreen onBack={jest.fn()} />, 'Probemos señas con movimiento'],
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
