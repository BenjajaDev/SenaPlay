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
      // Solo un paso con blanco puede ser opcional: «no existe el elemento» necesita un elemento.
      if (step.optional) expect(step.targetId).toBeTruthy();
    });
  });

  test('ninguna guía pasa de 5 pasos (una idea por paso)', () => {
    scripts.forEach((script) => expect(script.steps.length).toBeLessThanOrEqual(5));
  });

  test.each(['game.practice', 'game.spelling', 'game.cameraTranslation', 'game.dynamicMonitor', 'level.session'])(
    '%s subió de versión: quien vio la anterior ve la nueva',
    (id) => {
      expect(TUTORIAL_SCRIPTS[id].version).toBe(2);
      expect(needsTutorial({ [id]: 1 }, id)).toBe(true);
      expect(needsTutorial({ [id]: 2 }, id)).toBe(false);
    },
  );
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

  test('continue avanza un paso de evento, pero solo si el id es el del paso actual', () => {
    const state = run([a.start('game.memory')]);
    expect(run([a.continue('carta')], state).stepIndex).toBe(1);
    expect(run([a.continue('pareja')], state)).toBe(state); // otro paso: llegó tarde
    const tapStep = run([a.start('game.quiz')]);
    expect(run([a.continue('mira')], tapStep)).toBe(tapStep); // los pasos tap tienen su botón
    expect(run([a.continue('carta')])).toBe(INITIAL_TUTORIAL_STATE);
  });

  test('continue no se cuela si el evento real ya avanzó el paso (sin doble avance)', () => {
    const state = run([a.start('game.memory'), a.event('memory.cardFlipped'), a.continue('carta')]);
    expect(state.stepIndex).toBe(1);
  });

  test('continue en el último paso de evento termina el guion', () => {
    const state = run([a.start('game.quiz'), a.tap(), a.continue('elige')]);
    expect(state).toMatchObject({ status: 'done', outcome: 'completed' });
  });

  test('omit descarta solo pasos opcionales y con el id actual', () => {
    const start = run([a.start('level.session'), a.tap()]); // «pista» es opcional
    expect(currentStep(start).id).toBe('pista');
    expect(run([a.omit('vidas')], start)).toBe(start);
    expect(currentStep(run([a.omit('pista')], start)).id).toBe('responde');
    const required = run([a.start('level.session')]); // «vidas» no es opcional
    expect(run([a.omit('vidas')], required)).toBe(required);
  });

  test('omit del último paso opcional completa el guion', () => {
    const state = run([a.start('level.session'), a.tap(), a.tap(), a.event('level.answered'), a.event('level.submitted'), a.omit('sigue')]);
    expect(state).toMatchObject({ status: 'done', outcome: 'completed' });
  });

  test('skip y finish cierran con su resultado; reset vuelve a idle', () => {
    const running = run([a.start('onboarding')]);
    expect(run([a.skip()], running)).toMatchObject({ status: 'done', outcome: 'skipped' });
    expect(run([a.finish()], running)).toMatchObject({ status: 'done', outcome: 'completed' });
    expect(run([a.skip()])).toBe(INITIAL_TUTORIAL_STATE);
    expect(run([a.skip(), a.reset()], running)).toEqual(INITIAL_TUTORIAL_STATE);
  });

  test('abort corta solo el guion indicado mientras corre, sin dejarlo como visto', () => {
    const running = run([a.start('game.memory'), a.tap()]);
    expect(run([a.abort('game.memory')], running)).toEqual(INITIAL_TUTORIAL_STATE);
    expect(run([a.abort('tab.levels')], running)).toBe(running);
    const done = run([a.skip()], running);
    expect(run([a.abort('game.memory')], done)).toBe(done);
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
