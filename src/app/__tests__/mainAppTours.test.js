import { act, fireEvent, screen } from '@testing-library/react-native';
import LevelBuilder from '../../features/levels/domain/LevelBuilder';
import { CatalogProvider } from '../../features/levels/presentation/CatalogContext';
import { DICTIONARY_ENTRIES } from '../../features/signs/data/local/dictionaryData';
import { makeServices, renderWithTutorial } from '../../features/tutorial/presentation/__tests__/tutorialHarness';
import MainAppScreen from '../MainAppScreen';

jest.mock('../../features/auth/presentation/SessionProvider', () => ({
  useSession: () => ({ user: { id: 'u1', email: 'a@b.cl', user_metadata: { full_name: 'Ana' } }, refreshUser: jest.fn() }),
}));
jest.mock('../../features/progress/presentation/useUserProgress', () => () => ({
  levelProgress: { unlocked: [1], completed: {} },
  stats: { streak: 0 },
  lives: { config: { mode: 'session' }, available: 5 },
  isLoaded: true,
}));
jest.mock('expo-image-picker', () => ({}));

const LEVELS = [
  new LevelBuilder(1).title('Letras').addExercise({ type: 'multiple-choice', title: '¿Qué letra es?', sign: 'b', options: ['A', 'B'], correct: 'B' }).build(),
];

const EXTRA = {
  auth: { signOut: jest.fn() },
  mistakes: { getFrequent: async () => [], flush: jest.fn(), focusKeys: async () => [], record: jest.fn() },
  catalog: {
    getLocalLevels: () => LEVELS,
    getCachedLevels: async () => null,
    getLevels: async () => ({ levels: LEVELS, source: 'local', warnings: [] }),
  },
  signs: {
    getDictionary: async () => ({ entries: DICTIONARY_ENTRIES, source: 'local' }),
    getCachedDictionary: async () => null,
    getVocabulary: async () => ({ signs: [], source: 'remote' }),
    getCachedVocabulary: async () => null,
  },
  media: { listVideos: async () => ({ videos: [], source: 'remote' }), getCachedVideos: async () => null },
  profile: {},
  progress: {},
};

const flush = async (ms = 0) => {
  await act(async () => {
    jest.advanceTimersByTime(ms);
  });
};

async function mountApp(initial, { flagRows = [] } = {}) {
  const { services } = makeServices({ initial, flagRows, extra: EXTRA });
  await renderWithTutorial(
    <CatalogProvider>
      <MainAppScreen />
    </CatalogProvider>,
    { services },
  );
  await flush(600);
  return services;
}

const ONBOARDING_SEEN = { 'senaplay.tutorial.v1': { completed: { onboarding: 1 } } };

async function openTab(label) {
  await fireEvent.press(screen.getByRole('tab', { name: label }));
  await flush(600);
}

beforeEach(() => jest.useFakeTimers());
afterEach(() => jest.useRealTimers());

describe('MainAppScreen · guías de cada sección', () => {
  test('cada pestaña abre su guía la primera vez que se visita', async () => {
    await mountApp(ONBOARDING_SEEN);
    expect(screen.getByText('Esta es nuestra ruta: toca un nivel para practicar')).toBeTruthy();
    await fireEvent.press(screen.getByText('Saltar tutorial'));
    await flush(600);

    await openTab('Diccionario');
    expect(screen.getByText('Escribe aquí para buscar una seña')).toBeTruthy();
    await fireEvent.press(screen.getByText('Saltar tutorial'));
    await flush(600);

    await openTab('Juegos');
    expect(screen.getByText('Elige un juego para practicar conmigo')).toBeTruthy();
  });
});

describe('MainAppScreen · después de la bienvenida', () => {
  async function finishOnboarding(destination) {
    await fireEvent.press(screen.getByTestId('onboarding-next'));
    await fireEvent.press(screen.getByTestId('onboarding-next'));
    await fireEvent.press(screen.getByTestId('onboarding-choice-A'));
    await fireEvent.press(screen.getByTestId('onboarding-next'));
    await fireEvent.press(screen.getByTestId('onboarding-next'));
    await fireEvent.press(screen.getByTestId(`onboarding-go-${destination}`));
    await flush(600);
  }

  test('elegir Juegos abre la guía de Juegos, no la de Niveles', async () => {
    await mountApp({});
    await finishOnboarding('games');
    expect(screen.queryByTestId('onboarding-screen')).toBeNull();
    expect(screen.getByText('Elige un juego para practicar conmigo')).toBeTruthy();
    expect(screen.queryByText('Esta es nuestra ruta: toca un nivel para practicar')).toBeNull();
  });

  test('elegir Niveles abre la guía de Niveles', async () => {
    await mountApp({});
    await finishOnboarding('levels');
    expect(screen.getByText('Esta es nuestra ruta: toca un nivel para practicar')).toBeTruthy();
  });
});

describe('MainAppScreen · «Nuevo participante»', () => {
  test('vuelve a Niveles con la bienvenida y todas las guías desde cero', async () => {
    const allSeen = { 'senaplay.tutorial.v1': { completed: { onboarding: 1, 'tab.levels': 1, 'tab.profile': 1 } } };
    await mountApp(allSeen, { flagRows: [{ key: 'fair.kiosk', enabled: true }] });
    // La persona anterior dejó la app en el Perfil (se llega desde el menú de la cabecera).
    await fireEvent.press(screen.getByLabelText('Abrir menú de perfil'));
    await fireEvent.press(await screen.findByText('Editar perfil'));
    await flush(600);
    expect(screen.queryByTestId('coach-mark')).toBeNull();

    await fireEvent.press(screen.getByRole('button', { name: 'Nuevo participante' }));
    await fireEvent.press(await screen.findByText('Empezar'));
    await flush(600);

    expect(screen.getByTestId('onboarding-screen')).toBeTruthy();
    expect(screen.getByTestId('onboarding-progress').props.children).toMatch(/^Paso 1 de/);
    // Aunque salte la bienvenida, la siguiente persona no queda en el Perfil de la anterior.
    await fireEvent.press(screen.getByTestId('onboarding-skip'));
    await flush(600);
    expect(screen.getByText('Esta es nuestra ruta: toca un nivel para practicar')).toBeTruthy();
  });
});
