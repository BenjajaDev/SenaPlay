import { act, fireEvent, screen } from '@testing-library/react-native';
import fs from 'fs';
import path from 'path';
import DictionaryTabScreen from '../../../dictionary/presentation/DictionaryTabScreen';
import GamesTabScreen from '../../../games/presentation/GamesTabScreen';
import LevelBuilder from '../../../levels/domain/LevelBuilder';
import { CatalogProvider } from '../../../levels/presentation/CatalogContext';
import LevelsTabScreen from '../../../levels/presentation/LevelsTabScreen';
import ProgressTabScreen from '../../../progress/presentation/ProgressTabScreen';
import ProfileTabScreen from '../../../profile/presentation/ProfileTabScreen';
import VideoPlayerScreen from '../../../videos/presentation/VideoPlayerScreen';
import VideosTabScreen from '../../../videos/presentation/VideosTabScreen';
import { DICTIONARY_ENTRIES } from '../../../signs/data/local/dictionaryData';
import { TUTORIAL_SCRIPTS } from '../../domain/tutorialScripts';
import { makeServices, renderWithTutorial } from './tutorialHarness';

const VIDEO = { id: 'v1', title: 'Saludos en LSCh', category: 'Básico', durationSeconds: 95, url: 'https://cdn.supabase.co/v/saludos.mp4' };
const OTHER = { id: 'v2', title: 'La familia', category: 'Básico', durationSeconds: 120, url: 'https://cdn.supabase.co/v/familia.mp4' };
const USER = { id: 'u1', email: 'a@b.cl', user_metadata: { full_name: 'Ana' } };

const LEVELS = [
  new LevelBuilder(1).title('Letras').addExercise({ type: 'multiple-choice', title: '¿Qué letra es?', sign: 'b', options: ['A', 'B'], correct: 'B' }).build(),
];

const SERVICES = {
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
  media: { listVideos: async () => ({ videos: [VIDEO, OTHER], source: 'remote' }), getCachedVideos: async () => null },
  profile: {},
};

// Cada pantalla con su guion: el primer texto es lo que se ve al arrancar.
const SCREENS = [
  {
    id: 'tab.levels',
    render: () => (
      <CatalogProvider>
        <LevelsTabScreen levelProgress={{ completed: {} }} onOpenLevel={jest.fn()} isLoading={false} lives={{}} />
      </CatalogProvider>
    ),
  },
  { id: 'tab.dictionary', render: () => <DictionaryTabScreen /> },
  { id: 'tab.videos', render: () => <VideosTabScreen onScrollToTop={jest.fn()} /> },
  { id: 'video.player', render: () => <VideoPlayerScreen video={VIDEO} videos={[VIDEO, OTHER]} onSelect={jest.fn()} onBack={jest.fn()} /> },
  { id: 'tab.games', render: () => <GamesTabScreen onOpenGame={jest.fn()} /> },
  {
    id: 'tab.progress',
    render: () => (
      <ProgressTabScreen levelProgress={{ completed: {} }} userStats={{}} isLoading={false} frequentMistakes={[]} onOpenLevel={jest.fn()} />
    ),
  },
  { id: 'tab.profile', render: () => <ProfileTabScreen user={USER} onLogout={jest.fn()} onRefreshUser={jest.fn()} editTrigger={0} /> },
];

const NEW_SCRIPTS = SCREENS.map((item) => item.id);
const firstText = (id) => TUTORIAL_SCRIPTS[id].steps[0].text;
const seen = (completed = {}) => ({ 'senaplay.tutorial.v1': { completed: { onboarding: 1, ...completed } } });
const HELP = 'Ver la guía de esta pantalla';

async function flush() {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
}

async function mount(item, options = {}) {
  const setup = makeServices({ initial: seen(), ...options, extra: SERVICES });
  const view = await renderWithTutorial(item.render(), { services: setup.services });
  await flush();
  return { ...setup, view };
}

async function finishTour() {
  // Hasta 5 pasos: «Siguiente» / «¡Listo!» (todos los pasos de estas guías son «tap»).
  for (let i = 0; i < 5 && screen.queryByTestId('coach-mark'); i += 1) {
    await fireEvent.press(screen.getByTestId('coach-mark-next'));
    await flush();
  }
}

describe('guiones de pantallas', () => {
  test('hay un guion por cada pantalla y todos sus pasos son «tap»', () => {
    NEW_SCRIPTS.forEach((id) => {
      expect(TUTORIAL_SCRIPTS[id]).toBeTruthy();
      expect(TUTORIAL_SCRIPTS[id].steps.length).toBeGreaterThanOrEqual(2);
      expect(TUTORIAL_SCRIPTS[id].steps.length).toBeLessThanOrEqual(3);
      TUTORIAL_SCRIPTS[id].steps.forEach((step) => expect(step.completeOn).toBe('tap'));
    });
  });

  test('no usa el vocabulario de enseñanza', () => {
    NEW_SCRIPTS.forEach((id) =>
      TUTORIAL_SCRIPTS[id].steps.forEach((step) => expect(step.text).not.toMatch(/aprend|ense[ñn]|curso|lecci/i)),
    );
  });

  test('cada targetId de un paso lo registra alguna pantalla con <TutorialTarget id="…">', () => {
    const files = [];
    const walk = (dir) =>
      fs.readdirSync(dir, { withFileTypes: true }).forEach((entry) => {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) {
          if (entry.name !== '__tests__') walk(full);
        } else if (full.endsWith('.js')) files.push(fs.readFileSync(full, 'utf8'));
      });
    walk(path.join(__dirname, '../../..'));
    const source = files.join('\n');
    // Acepta id="x.y" o una expresión con 'x.y' entre comillas (ej. solo la primera fila).
    const registered = (targetId) => new RegExp(`id=(\\{[^}]*)?["']${targetId.replace('.', '\\.')}["']`).test(source);
    const missing = Object.values(TUTORIAL_SCRIPTS).flatMap((script) =>
      script.steps.filter((step) => step.targetId && !registered(step.targetId)).map((step) => `${script.id}/${step.id}: ${step.targetId}`),
    );
    expect(missing).toEqual([]);
  });
});

describe.each(SCREENS)('guía de $id', (item) => {
  test('arranca sola la primera vez, recorre los pasos y no vuelve a aparecer', async () => {
    const { storage, view } = await mount(item);
    expect(screen.getByText(firstText(item.id))).toBeTruthy();

    await finishTour();
    expect(screen.queryByTestId('coach-mark')).toBeNull();
    expect(storage.data.get('senaplay.tutorial.v1').completed[item.id]).toBe(1);

    await view.unmount();
    await renderWithTutorial(item.render(), { services: makeServices({ initial: { 'senaplay.tutorial.v1': storage.data.get('senaplay.tutorial.v1') }, extra: SERVICES }).services });
    await flush();
    expect(screen.queryByTestId('coach-mark')).toBeNull();
  });

  test('con tutorial.screenTours apagado no arranca sola, pero el botón «?» la muestra', async () => {
    await mount(item, { flagRows: [{ key: 'tutorial.screenTours', enabled: false }] });
    expect(screen.queryByTestId('coach-mark')).toBeNull();
    await fireEvent.press(screen.getByLabelText(HELP));
    expect(screen.getByText(firstText(item.id))).toBeTruthy();
  });

  test('el botón «?» repite la guía aunque ya se haya visto', async () => {
    await mount(item, { initial: seen({ [item.id]: 1 }) });
    expect(screen.queryByTestId('coach-mark')).toBeNull();
    await fireEvent.press(screen.getByLabelText(HELP));
    expect(screen.getByText(firstText(item.id))).toBeTruthy();
  });

  test('con tutorial.enabled apagado no hay guía ni botón «?»', async () => {
    await mount(item, { flagRows: [{ key: 'tutorial.enabled', enabled: false }] });
    expect(screen.queryByTestId('coach-mark')).toBeNull();
    expect(screen.queryByLabelText(HELP)).toBeNull();
  });

  test('mientras la bienvenida está pendiente la guía de la pantalla espera', async () => {
    await mount(item, { initial: {} });
    expect(screen.queryByTestId('coach-mark')).toBeNull();
  });
});
