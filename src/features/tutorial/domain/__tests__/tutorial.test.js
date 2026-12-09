import { INITIAL_TUTORIAL_STATE, currentStep, isLastStep, needsTutorial, tutorialActions as a, tutorialReducer } from '../tutorialMachine';
import { TUTORIAL_POSES, TUTORIAL_SCRIPTS } from '../tutorialScripts';

const run = (actions, state = INITIAL_TUTORIAL_STATE) => actions.reduce(tutorialReducer, state);

describe('guiones del tutorial', () => {
  const scripts = Object.values(TUTORIAL_SCRIPTS);

  test('incluye onboarding, pantallas principales, juegos y sesión de nivel', () => {
    expect(Object.keys(TUTORIAL_SCRIPTS).sort()).toEqual(
      [
        'onboarding',
        'game.memory',
        'game.quiz',
        'game.practice',
        'game.spelling',
        'game.cameraTranslation',
        'game.dynamicMonitor',
        'level.session',
        'tab.levels',
        'tab.dictionary',
        'tab.videos',
        'video.player',
        'tab.games',
        'tab.progress',
        'tab.profile',
      ].sort(),
    );
  });

  test.each(scripts.map((s) => [s.id, s]))('%s es válido', (_id, script) => {
    expect(TUTORIAL_SCRIPTS[script.id]).toBe(script);
    expect(Number.isInteger(script.version) && script.version >= 1).toBe(true);
    const ids = script.steps.map((s) => s.id);
    expect(new Set(ids).size).toBe(ids.length);
    script.steps.forEach((step) => {
      expect(step.text.length).toBeGreaterThan(0);
      expect(step.text.length).toBeLessThanOrEqual(60);
      expect(TUTORIAL_POSES).toContain(step.pose);
      expect(step.completeOn === 'tap' || /^[a-z][A-Za-z]*\.[a-z][A-Za-z]*$/.test(step.completeOn)).toBe(true);
    });
  });
});

describe('tutorialReducer', () => {
  test('start deja el guion en el primer paso; uno desconocido no hace nada', () => {
    const state = run([a.start('game.quiz')]);
    expect(state).toMatchObject({ status: 'running', stepIndex: 0 });
    expect(currentStep(state).id).toBe('mira');
    expect(run([a.start('nope')])).toBe(INITIAL_TUTORIAL_STATE);
  });

  test('tap avanza en pasos tap y termina al completar el último', () => {
    let state = run([a.start('game.quiz'), a.tap()]);
    expect(currentStep(state).completeOn).toBe('quiz.answered');
    expect(isLastStep(state)).toBe(true);
    expect(run([a.tap()], state)).toBe(state); // tap no avanza un paso de evento
    state = run([a.event('quiz.answered')], state);
    expect(state).toMatchObject({ status: 'done', outcome: 'completed' });
  });

  test('un evento solo avanza si coincide con el paso actual', () => {
    const state = run([a.start('game.memory')]);
    expect(run([a.event('memory.pairAttempted')], state)).toBe(state);
    expect(run([a.event('memory.cardFlipped')], state).stepIndex).toBe(1);
    const tapStep = run([a.start('game.quiz')]);
    expect(run([a.event('tap')], tapStep)).toBe(tapStep);
  });

  test('skip y finish cierran con su resultado; reset vuelve a idle', () => {
    const running = run([a.start('onboarding')]);
    expect(run([a.skip()], running)).toMatchObject({ status: 'done', outcome: 'skipped' });
    expect(run([a.finish()], running)).toMatchObject({ status: 'done', outcome: 'completed' });
    expect(run([a.skip()])).toBe(INITIAL_TUTORIAL_STATE);
    expect(run([a.skip(), a.reset()], running)).toEqual(INITIAL_TUTORIAL_STATE);
  });

  test('onboarding recorre sus 5 pasos', () => {
    const state = run([
      a.start('onboarding'),
      a.tap(),
      a.tap(),
      a.event('onboarding.choiceCorrect'),
      a.tap(),
      a.event('onboarding.destination'),
    ]);
    expect(state).toMatchObject({ status: 'done', outcome: 'completed' });
  });
});

describe('needsTutorial', () => {
  test('muestra si no se vio', () => {
    expect(needsTutorial({}, 'onboarding')).toBe(true);
    expect(needsTutorial({ onboarding: 1 }, 'onboarding')).toBe(false);
    expect(needsTutorial({}, 'desconocido')).toBe(false);
  });

  test('subir la versión lo vuelve a mostrar', () => {
    expect(needsTutorial({ onboarding: 1 }, 'onboarding', 2)).toBe(true);
    expect(needsTutorial({ onboarding: 2 }, 'onboarding', 2)).toBe(false);
  });
});
