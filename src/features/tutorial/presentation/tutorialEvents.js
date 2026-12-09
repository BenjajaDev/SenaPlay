// Emisor de eventos del tutorial a nivel de módulo: el juego llama
// `emitTutorialEvent('memory.cardFlipped')` sin importar si hay tutorial o
// provider montado. Sin provider (tests, pantallas aisladas) no hace nada.

let listener = null;

/** Lo registra <TutorialProvider>; devuelve la función para desregistrarlo. */
export function setTutorialEventListener(next) {
  listener = next;
  return () => {
    if (listener === next) listener = null;
  };
}

/** Avisa al tutorial que pasó algo (ej. 'quiz.answered'). Seguro de llamar siempre. */
export function emitTutorialEvent(name) {
  try {
    listener?.(name);
  } catch {
    /* el tutorial nunca debe romper un juego */
  }
}
