/**
 * Guiones del tutorial (datos puros, sin React ni almacenamiento).
 *
 * Un guion = { id, version, steps }. Subir `version` hace que quienes ya lo
 * vieron lo vuelvan a ver (útil si cambia el flujo del juego).
 *
 * Cada paso:
 *   id         único dentro del guion
 *   targetId   (opcional) elemento a resaltar; lo registra la pantalla con
 *              `useTutorialTarget(targetId)`. Sin él, la tarjeta va centrada.
 *   placement  (opcional) 'top' | 'bottom': dónde va la tarjeta cuando NO hay
 *              targetId (pantallas con cámara: así no tapa el visor entero)
 *   pose       pose de Gesti: 'saluda' | 'senala' | 'celebra' | 'piensa'
 *   text       texto breve, amable y sin jerga (máx. 60 caracteres)
 *   completeOn 'tap' (botón «Siguiente») o un evento `area.evento` que emite
 *              el juego con `emitTutorialEvent(...)`.
 *   cta        (opcional) texto del botón en pasos 'tap'.
 */

export const TUTORIAL_POSES = Object.freeze(['saluda', 'senala', 'celebra', 'piensa']);

export const ONBOARDING_ID = 'onboarding';

// Eventos que usa el onboarding (los emite OnboardingScreen).
export const ONBOARDING_EVENTS = Object.freeze({
  choiceCorrect: 'onboarding.choiceCorrect',
  destination: 'onboarding.destination',
});

export const TUTORIAL_SCRIPTS = Object.freeze({
  [ONBOARDING_ID]: {
    id: ONBOARDING_ID,
    version: 1,
    steps: [
      { id: 'hola', pose: 'saluda', text: '¡Hola! Soy Gesti. ¡Aprendamos Lengua de Señas Chilena!', completeOn: 'tap', cta: '¡Vamos!' },
      { id: 'cuerpo', pose: 'senala', text: 'Las señas usan manos, cara y cuerpo.', completeOn: 'tap' },
      { id: 'elige', pose: 'piensa', text: 'Toca la seña de la letra A', completeOn: ONBOARDING_EVENTS.choiceCorrect },
      { id: 'camara', pose: 'senala', text: 'La cámara mira tus manos para ayudarte.', completeOn: 'tap' },
      { id: 'destino', pose: 'celebra', text: '¿Por dónde empiezas?', completeOn: ONBOARDING_EVENTS.destination },
    ],
  },
  'game.memory': {
    id: 'game.memory',
    version: 1,
    steps: [
      { id: 'carta', targetId: 'memory.card', pose: 'senala', text: 'Toca una carta', completeOn: 'memory.cardFlipped' },
      { id: 'pareja', targetId: 'memory.board', pose: 'piensa', text: 'Busca su pareja: seña y letra', completeOn: 'memory.pairAttempted' },
      { id: 'todas', pose: 'celebra', text: '¡Encuéntralas todas!', completeOn: 'tap', cta: '¡Listo!' },
    ],
  },
  'game.quiz': {
    id: 'game.quiz',
    version: 1,
    steps: [
      { id: 'mira', targetId: 'quiz.sign', pose: 'senala', text: 'Mira la seña', completeOn: 'tap' },
      { id: 'elige', targetId: 'quiz.options', pose: 'piensa', text: 'Elige antes que se acabe la barra', completeOn: 'quiz.answered' },
    ],
  },
  'game.practice': {
    id: 'game.practice',
    version: 1,
    steps: [
      { id: 'mano', placement: 'bottom', pose: 'senala', text: 'Pon tu mano frente a la cámara', completeOn: 'practice.handDetected' },
      { id: 'copia', targetId: 'practice.modes', pose: 'piensa', text: 'En Práctica guiada copia la mano guía', completeOn: 'tap' },
      { id: 'acierto', targetId: 'practice.banner', pose: 'celebra', text: 'Al acertar verás un ✓', completeOn: 'tap', cta: '¡Listo!' },
    ],
  },
  'game.spelling': {
    id: 'game.spelling',
    version: 1,
    steps: [
      { id: 'palabra', targetId: 'spelling.word', pose: 'senala', text: 'Mira la palabra', completeOn: 'tap' },
      { id: 'letras', targetId: 'spelling.guide', pose: 'piensa', text: 'Haz cada letra, una por una', completeOn: 'tap' },
      { id: 'quieto', placement: 'bottom', pose: 'senala', text: 'Quédate quieto un momento', completeOn: 'spelling.letterAccepted' },
    ],
  },
  'game.cameraTranslation': {
    id: 'game.cameraTranslation',
    version: 1,
    steps: [
      { id: 'senas', placement: 'bottom', pose: 'senala', text: 'Haz señas: el texto sale aquí', completeOn: 'translation.detected' },
      { id: 'borrar', targetId: 'translation.erase', pose: 'piensa', text: 'Toca Borrar para empezar de nuevo', completeOn: 'tap', cta: '¡Listo!' },
    ],
  },
  'game.dynamicMonitor': {
    id: 'game.dynamicMonitor',
    version: 1,
    steps: [
      { id: 'movimiento', placement: 'top', pose: 'senala', text: 'Prueba señas con movimiento', completeOn: 'tap' },
      { id: 'grabar', targetId: 'dynamic.record', pose: 'piensa', text: 'Toca grabar y haz la seña', completeOn: 'dynamic.recorded' },
      { id: 'falla', placement: 'top', pose: 'celebra', text: 'Puede fallar: ¡así mejoramos!', completeOn: 'tap', cta: '¡Listo!' },
    ],
  },
  'level.session': {
    id: 'level.session',
    version: 1,
    steps: [
      { id: 'responde', targetId: 'level.answer', pose: 'senala', text: 'Responde para avanzar', completeOn: 'tap' },
      { id: 'vidas', targetId: 'level.lives', pose: 'senala', text: 'Los corazones son tus vidas', completeOn: 'tap' },
      { id: 'pista', targetId: 'level.hint', pose: 'piensa', text: '¿Te trabaste? Toca la pista', completeOn: 'tap', cta: '¡Listo!' },
    ],
  },
});

export function getScript(scriptId) {
  return TUTORIAL_SCRIPTS[scriptId] || null;
}
