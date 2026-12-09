import { getScript } from './tutorialScripts';

/**
 * Máquina de estados del tutorial (reducer puro, mismo estilo que
 * levels/domain/sessionMachine.js).
 *
 *   idle ──start──▶ running ──(último paso completado | skip | finish)──▶ done
 *     ▲                                                                    │
 *     └──────────────────────────── reset ◀────────────────────────────────┘
 *
 * `outcome` distingue «completed» de «skipped»; para persistir ambos cuentan
 * como visto (no se vuelve a mostrar solo), pero la UI puede diferenciarlos.
 *
 * Un paso de evento nunca debe quedar sin salida: CONTINUE lo avanza a mano
 * (botón «Seguir» que el CoachMark ofrece pasado EVENT_FALLBACK_MS) y OMIT
 * descarta un paso `optional` cuyo elemento no existe en esta pantalla. Ambos
 * llevan el id del paso para ignorarse si el juego ya avanzó (carrera entre el
 * evento real y el botón o el temporizador).
 *
 * ABORT corta un guion cuya pantalla se desmontó (la persona salió del juego a
 * mitad de la guía): vuelve a idle SIN marcarlo como visto, para que se muestre
 * completo la próxima vez y no quede «en curso» bloqueando las demás guías.
 */

// Tiempo que un paso de evento espera la acción de la persona antes de ofrecer «Seguir».
export const EVENT_FALLBACK_MS = 6000;
// Tiempo que se espera a que aparezca el elemento de un paso antes de omitirlo
// (si es `optional`) o de mostrarlo centrado.
export const TARGET_GRACE_MS = 500;

export const INITIAL_TUTORIAL_STATE = Object.freeze({ status: 'idle', scriptId: null, stepIndex: 0, outcome: null });

export const TUTORIAL_ACTIONS = Object.freeze({
  START: 'start',
  TAP: 'tap',
  EVENT: 'event',
  CONTINUE: 'continue',
  OMIT: 'omit',
  SKIP: 'skip',
  FINISH: 'finish',
  ABORT: 'abort',
  RESET: 'reset',
});

export const tutorialActions = {
  start: (scriptId) => ({ type: TUTORIAL_ACTIONS.START, scriptId }),
  tap: () => ({ type: TUTORIAL_ACTIONS.TAP }),
  event: (name) => ({ type: TUTORIAL_ACTIONS.EVENT, name }),
  continue: (stepId) => ({ type: TUTORIAL_ACTIONS.CONTINUE, stepId }),
  omit: (stepId) => ({ type: TUTORIAL_ACTIONS.OMIT, stepId }),
  skip: () => ({ type: TUTORIAL_ACTIONS.SKIP }),
  finish: () => ({ type: TUTORIAL_ACTIONS.FINISH }),
  abort: (scriptId) => ({ type: TUTORIAL_ACTIONS.ABORT, scriptId }),
  reset: () => ({ type: TUTORIAL_ACTIONS.RESET }),
};

export function currentStep(state) {
  if (state.status !== 'running') return null;
  return getScript(state.scriptId)?.steps[state.stepIndex] || null;
}

export function stepCount(state) {
  return getScript(state.scriptId)?.steps.length || 0;
}

export function isLastStep(state) {
  return state.status === 'running' && state.stepIndex >= stepCount(state) - 1;
}

function advance(state) {
  if (isLastStep(state)) return { ...state, status: 'done', outcome: 'completed' };
  return { ...state, stepIndex: state.stepIndex + 1 };
}

export function tutorialReducer(state = INITIAL_TUTORIAL_STATE, action) {
  switch (action.type) {
    case TUTORIAL_ACTIONS.START: {
      const script = getScript(action.scriptId);
      // Un guion desconocido o vacío no arranca nada (no rompe la pantalla).
      if (!script || script.steps.length === 0) return state;
      return { status: 'running', scriptId: script.id, stepIndex: 0, outcome: null };
    }
    case TUTORIAL_ACTIONS.TAP: {
      const step = currentStep(state);
      return step && step.completeOn === 'tap' ? advance(state) : state;
    }
    case TUTORIAL_ACTIONS.EVENT: {
      const step = currentStep(state);
      // Eventos que no corresponden al paso actual se ignoran: el juego puede
      // emitir todo lo que pase sin saber en qué paso va el tutorial.
      return step && step.completeOn !== 'tap' && step.completeOn === action.name ? advance(state) : state;
    }
    case TUTORIAL_ACTIONS.CONTINUE: {
      // Salida de un paso de evento que la persona no logra (o no quiere) hacer.
      const step = currentStep(state);
      return step && step.completeOn !== 'tap' && step.id === action.stepId ? advance(state) : state;
    }
    case TUTORIAL_ACTIONS.OMIT: {
      const step = currentStep(state);
      return step && step.optional && step.id === action.stepId ? advance(state) : state;
    }
    case TUTORIAL_ACTIONS.SKIP:
      return state.status === 'running' ? { ...state, status: 'done', outcome: 'skipped' } : state;
    case TUTORIAL_ACTIONS.FINISH:
      return state.status === 'running' ? { ...state, status: 'done', outcome: 'completed' } : state;
    case TUTORIAL_ACTIONS.ABORT:
      return state.status === 'running' && state.scriptId === action.scriptId ? INITIAL_TUTORIAL_STATE : state;
    case TUTORIAL_ACTIONS.RESET:
      return INITIAL_TUTORIAL_STATE;
    default:
      return state;
  }
}

/**
 * ¿Hay que mostrar el guion? No visto, o visto en una versión anterior.
 * `version` se puede forzar (tests / vista previa de una versión nueva).
 */
export function needsTutorial(completed = {}, scriptId, version = getScript(scriptId)?.version) {
  if (!getScript(scriptId)) return false;
  return (completed[scriptId] ?? 0) < version;
}
