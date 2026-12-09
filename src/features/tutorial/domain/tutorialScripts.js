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
 *              el juego con `emitTutorialEvent(...)`. El evento debe ser el
 *              INTENTO de la persona (tocó, mostró la mano, terminó de grabar),
 *              no el acierto: la IA puede no reconocer la seña. Aun así, pasado
 *              EVENT_FALLBACK_MS el CoachMark ofrece «Seguir» (acción CONTINUE).
 *   cta        (opcional) texto del botón en pasos 'tap'.
 *   optional   (opcional) con `targetId`: si el elemento no existe en este
 *              contexto (ej. la pista desactivada, «Verificar» en ejercicios que
 *              se envían solos), el paso se omite solo tras TARGET_GRACE_MS en
 *              vez de quedar apuntando a nada. Sin `optional`, un blanco que no
 *              aparece deja la tarjeta centrada.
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
      { id: 'hola', pose: 'saluda', text: '¡Hola! Soy Gesti. Yo también estoy practicando señas', completeOn: 'tap', cta: '¿Practicamos juntos?' },
      { id: 'cuerpo', pose: 'senala', text: 'Las señas usan manos, cara y cuerpo. ¡Fíjate en todo!', completeOn: 'tap' },
      { id: 'elige', pose: 'piensa', text: 'Probemos: toca la seña de la letra A', completeOn: ONBOARDING_EVENTS.choiceCorrect },
      { id: 'camara', pose: 'senala', text: 'La cámara mira tus manos mientras practicas.', completeOn: 'tap' },
      { id: 'destino', pose: 'celebra', text: '¡Lo logramos! ¿Por dónde empezamos?', completeOn: ONBOARDING_EVENTS.destination },
    ],
  },
  'game.memory': {
    id: 'game.memory',
    version: 1,
    steps: [
      { id: 'carta', targetId: 'memory.card', pose: 'senala', text: 'Probemos: toca una carta', completeOn: 'memory.cardFlipped' },
      { id: 'pareja', targetId: 'memory.board', pose: 'piensa', text: 'Busquemos su pareja: seña y letra', completeOn: 'memory.pairAttempted' },
      { id: 'todas', pose: 'celebra', text: '¡Juntos las encontramos todas!', completeOn: 'tap', cta: '¡Listo!' },
    ],
  },
  'game.quiz': {
    id: 'game.quiz',
    version: 1,
    steps: [
      { id: 'mira', targetId: 'quiz.sign', pose: 'senala', text: 'Mira la seña con calma', completeOn: 'tap' },
      { id: 'elige', targetId: 'quiz.options', pose: 'piensa', text: 'Elige antes que se acabe la barra. ¡Tú puedes!', completeOn: 'quiz.answered' },
    ],
  },
  'game.practice': {
    id: 'game.practice',
    version: 2,
    steps: [
      { id: 'mano', placement: 'bottom', pose: 'senala', text: 'Pon tu mano frente a la cámara: ¡practiquemos!', completeOn: 'practice.handDetected' },
      { id: 'banner', targetId: 'practice.banner', pose: 'piensa', text: 'Aquí sale lo que la IA ve en tu mano', completeOn: 'tap' },
      { id: 'modos', targetId: 'practice.modes', pose: 'senala', text: 'Toca Práctica guiada para copiar la mano guía', completeOn: 'practice.guided' },
      { id: 'sena', targetId: 'practice.sign', optional: true, pose: 'piensa', text: 'Con las flechas cambias la seña a copiar', completeOn: 'practice.signChanged' },
      { id: 'acierto', targetId: 'practice.banner', pose: 'celebra', text: 'Al acertar verás un ✓. ¡Lo logramos!', completeOn: 'tap', cta: '¡Listo!' },
    ],
  },
  'game.spelling': {
    id: 'game.spelling',
    version: 2,
    steps: [
      { id: 'palabra', targetId: 'spelling.word', pose: 'senala', text: 'Esta es la palabra: la armamos letra por letra', completeOn: 'tap' },
      { id: 'guia', targetId: 'spelling.guide', pose: 'piensa', text: 'Así se ve la letra que toca. ¡Imitémosla!', completeOn: 'tap' },
      { id: 'intenta', placement: 'bottom', pose: 'senala', text: 'Haz la seña frente a la cámara. Yo espero contigo', completeOn: 'spelling.letterTried' },
      { id: 'reiniciar', targetId: 'spelling.restart', optional: true, pose: 'piensa', text: '¿Te enredaste? Reiniciar vuelve a la primera letra', completeOn: 'tap', cta: '¡Listo!' },
    ],
  },
  'game.cameraTranslation': {
    id: 'game.cameraTranslation',
    version: 2,
    steps: [
      { id: 'mano', placement: 'bottom', pose: 'senala', text: 'Haz una seña frente a la cámara. ¡Miro contigo!', completeOn: 'translation.handSeen' },
      { id: 'texto', targetId: 'translation.output', pose: 'piensa', text: 'Aquí va saliendo el texto que lee la IA', completeOn: 'tap' },
      { id: 'borrar', targetId: 'translation.erase', pose: 'senala', text: 'Toca Borrar para quitar la última letra', completeOn: 'translation.erased' },
      { id: 'controles', targetId: 'translation.controls', pose: 'celebra', text: 'Pausar, Espacio y Limpiar: úsalos cuando quieras', completeOn: 'tap', cta: '¡Listo!' },
    ],
  },
  'game.dynamicMonitor': {
    id: 'game.dynamicMonitor',
    version: 2,
    steps: [
      { id: 'senas', targetId: 'dynamic.signs', pose: 'senala', text: 'Estas son las señas que la IA conoce. ¡Pruébalas!', completeOn: 'tap' },
      { id: 'grabar', targetId: 'dynamic.record', pose: 'piensa', text: 'Toca Grabar y haz tu seña con movimiento', completeOn: 'dynamic.recorded' },
      { id: 'resultado', targetId: 'dynamic.result', pose: 'senala', text: 'Aquí sale lo que la IA entendió, con su porcentaje', completeOn: 'tap' },
      { id: 'otra', targetId: 'dynamic.record', pose: 'celebra', text: 'Puede fallar: yo también me confundo. ¡Otra vez!', completeOn: 'tap', cta: '¡Listo!' },
    ],
  },
  'level.session': {
    id: 'level.session',
    version: 2,
    steps: [
      { id: 'vidas', targetId: 'level.lives', pose: 'senala', text: 'Los corazones son tus vidas: un error resta uno', completeOn: 'tap' },
      { id: 'pista', targetId: 'level.hint', optional: true, pose: 'piensa', text: 'La ampolleta da una pista, pero resta puntos', completeOn: 'tap' },
      { id: 'responde', targetId: 'level.answer', pose: 'senala', text: 'Elige tu respuesta. ¡Vamos juntos!', completeOn: 'level.answered' },
      { id: 'verifica', targetId: 'level.check', optional: true, pose: 'senala', text: 'Ahora toca Verificar para ver cómo te fue', completeOn: 'level.submitted' },
      { id: 'sigue', targetId: 'level.next', optional: true, pose: 'celebra', text: 'Toca Continuar para seguir practicando', completeOn: 'level.continued' },
    ],
  },
  // Guías de las pantallas principales: cortas (2-3 pasos) y solo por «tap», así nunca
  // dependen de que la persona haga algo. Arrancan solas la primera vez (flag
  // `tutorial.screenTours`) y se repiten con el botón «?» de la cabecera.
  'tab.levels': {
    id: 'tab.levels',
    version: 1,
    steps: [
      { id: 'ruta', targetId: 'levels.path', pose: 'senala', text: 'Esta es nuestra ruta: toca un nivel para practicar', completeOn: 'tap' },
      { id: 'candados', targetId: 'levels.progress', pose: 'piensa', text: 'Los candados se abren al completar el nivel anterior', completeOn: 'tap', cta: '¡Listo!' },
    ],
  },
  'tab.dictionary': {
    id: 'tab.dictionary',
    version: 1,
    steps: [
      { id: 'buscar', targetId: 'dictionary.search', pose: 'senala', text: 'Escribe aquí para buscar una seña', completeOn: 'tap' },
      { id: 'temas', targetId: 'dictionary.modes', pose: 'piensa', text: 'Elige deletreo o señas reales, y filtra por tema', completeOn: 'tap' },
      { id: 'ver', pose: 'saluda', text: 'Toca una seña para verla grande y practicarla', completeOn: 'tap', cta: '¡Listo!' },
    ],
  },
  'tab.videos': {
    id: 'tab.videos',
    version: 1,
    steps: [
      { id: 'lista', targetId: 'videos.list', pose: 'senala', text: 'Videos cortos de personas Sordas, por nivel', completeOn: 'tap' },
      { id: 'abrir', pose: 'piensa', text: 'Toca uno y practiquemos mirándolo con calma', completeOn: 'tap', cta: '¡Listo!' },
    ],
  },
  'video.player': {
    id: 'video.player',
    version: 1,
    steps: [
      { id: 'controles', targetId: 'video.frame', pose: 'senala', text: 'Pausa o retrocede el video las veces que quieras', completeOn: 'tap' },
      { id: 'mas', targetId: 'video.more', pose: 'piensa', text: 'Al terminar, seguimos con otro video', completeOn: 'tap', cta: '¡Listo!' },
    ],
  },
  'tab.games': {
    id: 'tab.games',
    version: 1,
    steps: [
      { id: 'elige', targetId: 'games.grid', pose: 'senala', text: 'Elige un juego para practicar conmigo', completeOn: 'tap' },
      { id: 'primera', pose: 'celebra', text: 'Cada juego trae su guía la primera vez', completeOn: 'tap', cta: '¡Listo!' },
    ],
  },
  'tab.progress': {
    id: 'tab.progress',
    version: 1,
    steps: [
      { id: 'resumen', targetId: 'progress.stats', pose: 'senala', text: 'Aquí vemos lo que hemos practicado', completeOn: 'tap' },
      { id: 'racha', targetId: 'progress.days', pose: 'celebra', text: 'Practicar seguido suma días. ¡Vamos por más!', completeOn: 'tap', cta: '¡Listo!' },
    ],
  },
  'tab.profile': {
    id: 'tab.profile',
    version: 1,
    steps: [
      { id: 'ajustes', targetId: 'profile.prefs', pose: 'senala', text: 'Aquí cambias el tema, la vibración y la letra', completeOn: 'tap' },
      { id: 'guias', targetId: 'profile.guides', pose: 'piensa', text: '¿Quieres ver mis guías otra vez? Toca aquí', completeOn: 'tap', cta: '¡Listo!' },
    ],
  },
});

export function getScript(scriptId) {
  return TUTORIAL_SCRIPTS[scriptId] || null;
}
