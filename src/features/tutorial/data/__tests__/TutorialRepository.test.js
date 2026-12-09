import { memoryStorage } from '../../../../../jest/fakes';
import { createServices } from '../../../../core/di/ServicesProvider';
import { createJsonStorage } from '../../../../core/storage/jsonStorage';
import { createTutorialRepository } from '../TutorialRepository';

const KEY = 'senaplay.tutorial.v1';

describe('TutorialRepository', () => {
  test('guarda por dispositivo (clave sin usuario) y lee la versión', async () => {
    const storage = memoryStorage();
    const repo = createTutorialRepository({ storage });
    expect(await repo.isCompleted('onboarding', 1)).toBe(false);
    await repo.markCompleted('onboarding', 1);
    expect(storage.data.get(KEY)).toEqual({ completed: { onboarding: 1 } });
    expect(await repo.isCompleted('onboarding', 1)).toBe(true);
    expect(await repo.isCompleted('onboarding', 2)).toBe(false); // subió la versión
    expect(await repo.getCompleted()).toEqual({ onboarding: 1 });
  });

  test('no baja una versión ya guardada y conserva otros guiones', async () => {
    const storage = memoryStorage({ [KEY]: { completed: { onboarding: 3, 'game.quiz': 1 } } });
    const repo = createTutorialRepository({ storage });
    await repo.markCompleted('onboarding', 1);
    expect(await repo.getCompleted()).toEqual({ onboarding: 3, 'game.quiz': 1 });
  });

  test('dos escrituras seguidas no se pisan', async () => {
    const repo = createTutorialRepository({ storage: memoryStorage() });
    await Promise.all([repo.markCompleted('a.b', 1), repo.markCompleted('c.d', 1)]);
    expect(await repo.getCompleted()).toEqual({ 'a.b': 1, 'c.d': 1 });
  });

  test('datos corruptos o con forma inesperada devuelven los defaults', async () => {
    for (const bad of ['no-json', { completed: 'x' }, null, [], { completed: { onboarding: 'uno', ok: 2 } }]) {
      const repo = createTutorialRepository({ storage: memoryStorage({ [KEY]: bad }) });
      const completed = await repo.getCompleted();
      expect(completed.onboarding).toBeUndefined();
    }
    const backend = { getItem: async () => '{corrupto', setItem: async () => {}, removeItem: async () => {} };
    expect(await createTutorialRepository({ storage: createJsonStorage(backend) }).getCompleted()).toEqual({});
  });

  test('resetAll borra todo el progreso', async () => {
    const storage = memoryStorage({ [KEY]: { completed: { onboarding: 1 } } });
    const repo = createTutorialRepository({ storage });
    await repo.resetAll();
    expect(storage.data.has(KEY)).toBe(false);
    expect(await repo.getCompleted()).toEqual({});
  });

  test('está registrado en el composition root', () => {
    const services = createServices({ supabase: {}, storage: memoryStorage() });
    expect(typeof services.tutorial.markCompleted).toBe('function');
  });
});
