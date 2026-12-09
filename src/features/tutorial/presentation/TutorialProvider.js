import { createContext, useCallback, useContext, useEffect, useMemo, useReducer, useRef, useState } from 'react';
import { useWindowDimensions, View, StyleSheet } from 'react-native';
import { useServices } from '../../../core/di/ServicesProvider';
import { useRemoteConfig } from '../../remoteConfig/presentation/RemoteConfigProvider';
import {
  currentStep,
  INITIAL_TUTORIAL_STATE,
  isLastStep,
  needsTutorial,
  stepCount,
  TARGET_GRACE_MS,
  tutorialActions,
  tutorialReducer,
} from '../domain/tutorialMachine';
import { getScript, ONBOARDING_ID } from '../domain/tutorialScripts';
import CoachMark from './CoachMark';
import defaultRenderMascot from './mascotSlot';
import { emitTutorialEvent, setTutorialEventListener } from './tutorialEvents';

export { emitTutorialEvent };

// Valor por defecto sin provider: todo es inerte, así una pantalla (o un test)
// que use los hooks sin tutorial montado no falla.
const NOOP_CONTEXT = {
  state: INITIAL_TUTORIAL_STATE,
  ready: false,
  enabled: false,
  completed: {},
  targets: {},
  renderMascot: defaultRenderMascot,
  start: () => {},
  tap: () => {},
  emit: () => {},
  skip: () => {},
  abort: () => {},
  resetAll: async () => {},
  registerTarget: () => {},
  unregisterTarget: () => {},
};

const TutorialContext = createContext(NOOP_CONTEXT);

const sameRect = (a, b) =>
  a && b && Math.abs(a.x - b.x) < 1 && Math.abs(a.y - b.y) < 1 && Math.abs(a.width - b.width) < 1 && Math.abs(a.height - b.height) < 1;

/**
 * Estado global del tutorial: guion activo (máquina pura), progreso guardado
 * por dispositivo y rectángulos de los elementos a resaltar. También dibuja el
 * CoachMark de los guiones de juego (el onboarding es una pantalla completa,
 * `OnboardingScreen`, y no usa el CoachMark).
 *
 * Va debajo de Config remota (lee `tutorial.enabled`) y envuelve el contenido.
 */
export function TutorialProvider({ children, renderMascot = defaultRenderMascot }) {
  const { tutorial } = useServices();
  const { isEnabled } = useRemoteConfig();
  const enabled = isEnabled('tutorial.enabled');
  const [state, dispatch] = useReducer(tutorialReducer, INITIAL_TUTORIAL_STATE);
  const [completed, setCompleted] = useState({});
  const [ready, setReady] = useState(false);
  const [targets, setTargets] = useState({});
  // Último paso (guion + id) que ya se mostró: su blanco llegó o venció el plazo.
  // Después ya no espera (si el blanco desaparece a mitad de paso, no parpadea).
  const [settledKey, setSettledKey] = useState(null);

  // Progreso guardado en este dispositivo.
  useEffect(() => {
    let mounted = true;
    tutorial
      .getCompleted()
      .then((value) => mounted && setCompleted(value))
      .finally(() => mounted && setReady(true));
    return () => {
      mounted = false;
    };
  }, [tutorial]);

  // Al terminar un guion (completo u omitido) queda como visto.
  useEffect(() => {
    if (state.status !== 'done' || !state.scriptId) return;
    const version = getScript(state.scriptId)?.version ?? 1;
    setCompleted((prev) => ({ ...prev, [state.scriptId]: Math.max(version, prev[state.scriptId] ?? 0) }));
    tutorial.markCompleted(state.scriptId, version);
  }, [state.status, state.scriptId, tutorial]);

  const emit = useCallback((name) => dispatch(tutorialActions.event(name)), []);

  // Los juegos emiten por el helper de módulo; mientras el provider vive, llega aquí.
  useEffect(() => setTutorialEventListener(emit), [emit]);

  const start = useCallback((scriptId) => dispatch(tutorialActions.start(scriptId)), []);
  const tap = useCallback(() => dispatch(tutorialActions.tap()), []);
  const skip = useCallback(() => dispatch(tutorialActions.skip()), []);
  const continueStep = useCallback((stepId) => dispatch(tutorialActions.continue(stepId)), []);
  const abort = useCallback((scriptId) => dispatch(tutorialActions.abort(scriptId)), []);

  const resetAll = useCallback(async () => {
    await tutorial.resetAll();
    setCompleted({});
    dispatch(tutorialActions.reset());
  }, [tutorial]);

  const registerTarget = useCallback((id, rect) => {
    setTargets((prev) => (sameRect(prev[id], rect) ? prev : { ...prev, [id]: rect }));
  }, []);
  const unregisterTarget = useCallback((id) => {
    setTargets((prev) => {
      if (!(id in prev)) return prev;
      const { [id]: _removed, ...rest } = prev;
      return rest;
    });
  }, []);

  const value = useMemo(
    () => ({ state, ready, enabled, completed, targets, renderMascot, start, tap, emit, skip, abort, resetAll, registerTarget, unregisterTarget }),
    [state, ready, enabled, completed, targets, renderMascot, start, tap, emit, skip, abort, resetAll, registerTarget, unregisterTarget],
  );

  const step = describeStep(state);
  const showCoachMark = enabled && state.status === 'running' && state.scriptId !== ONBOARDING_ID;
  const stepKey = step ? `${state.scriptId}:${step.id}` : null;
  const targetRect = step?.targetId ? targets[step.targetId] || null : null;
  // El paso espera su blanco (la tarjeta no se muestra todavía) hasta que se mide o vence el plazo.
  const pending = Boolean(step?.targetId) && !targetRect && settledKey !== stepKey;

  // Plazo para que aparezca el blanco: si no llega, un paso `optional` se omite
  // (el elemento no existe en este contexto) y uno obligatorio se muestra centrado.
  const stepId = step?.id;
  const optionalStep = Boolean(step?.optional);
  useEffect(() => {
    if (!showCoachMark || !pending) return undefined;
    const timer = setTimeout(() => {
      if (optionalStep) dispatch(tutorialActions.omit(stepId));
      else setSettledKey(stepKey);
    }, TARGET_GRACE_MS);
    return () => clearTimeout(timer);
  }, [showCoachMark, pending, optionalStep, stepId, stepKey]);

  // Blanco medido a tiempo: el paso queda «asentado».
  useEffect(() => {
    if (showCoachMark && targetRect) setSettledKey(stepKey);
  }, [showCoachMark, targetRect, stepKey]);

  // Un guion que se repite (botón «?») vuelve a esperar a sus blancos.
  useEffect(() => {
    if (state.status !== 'running') setSettledKey(null);
  }, [state.status]);

  return (
    <TutorialContext.Provider value={value}>
      <View style={styles.flex}>
        {children}
        {showCoachMark && step ? (
          <CoachMark
            step={step}
            rect={targetRect}
            pending={pending}
            onNext={tap}
            onContinue={() => continueStep(step.id)}
            onSkip={skip}
            renderMascot={renderMascot}
          />
        ) : null}
      </View>
    </TutorialContext.Provider>
  );
}

const styles = StyleSheet.create({ flex: { flex: 1 } });

/** Acceso crudo al contexto (CoachMark, OnboardingScreen, Perfil). */
export function useTutorialContext() {
  return useContext(TutorialContext);
}

/** Paso actual con su posición: { ...paso, index, total, isLast } o null. */
function describeStep(state) {
  const step = currentStep(state);
  return step ? { ...step, index: state.stepIndex, total: stepCount(state), isLast: isLastStep(state) } : null;
}

/**
 * Hook de un guion:
 *
 *   const { active, step, start, skip, replay } = useTutorial('game.memory', { autoStart: true });
 *
 * `autoStart` lo inicia una sola vez por dispositivo (y otra vez si sube la
 * versión del guion o se reinicia el progreso), siempre que el flag
 * `tutorial.enabled` esté activo, no haya otro guion en curso y la bienvenida
 * (onboarding) ya se haya visto.
 *
 * Lo usa la pantalla DUEÑA del guion: al desmontarse, si su guion sigue en
 * curso se corta (sin marcarlo como visto). Así salir de un juego a mitad de la
 * guía no deja una tarjeta huérfana que bloquee las guías de las demás pantallas.
 * Para solo repetir una guía (botón «?») basta `useTutorialContext().start`.
 */
export function useTutorial(scriptId, { autoStart = false } = {}) {
  const ctx = useContext(TutorialContext);
  const { state, ready, enabled, completed, start: startScript, skip: skipScript, abort } = ctx;
  const active = state.status === 'running' && state.scriptId === scriptId;

  useEffect(() => {
    if (!autoStart || !enabled || !ready) return;
    if (state.status === 'running') return;
    // Un guion ya terminado en esta sesión no se relanza hasta un reinicio.
    if (state.status === 'done' && state.scriptId === scriptId) return;
    // La bienvenida va primero: ningún otro guion arranca mientras esté pendiente
    // (así una pestaña que ya está montada no le gana el turno al onboarding).
    if (scriptId !== ONBOARDING_ID && needsTutorial(completed, ONBOARDING_ID)) return;
    if (needsTutorial(completed, scriptId)) startScript(scriptId);
  }, [autoStart, enabled, ready, state.status, state.scriptId, completed, scriptId, startScript]);

  useEffect(() => () => abort(scriptId), [abort, scriptId]);

  const start = useCallback(() => startScript(scriptId), [startScript, scriptId]);
  const skip = useCallback(() => active && skipScript(), [active, skipScript]);

  return { active, step: active ? describeStep(state) : null, start, skip, replay: start };
}

/**
 * Registra un elemento como blanco de un paso:
 *
 *   const target = useTutorialTarget('memory.board');
 *   <View ref={target.ref} onLayout={target.onLayout}>…</View>
 *
 * Mide en coordenadas de ventana al montar, al cambiar el layout, al girar la
 * pantalla y, mientras es el blanco del paso en curso, cada medio segundo
 * (mejor esfuerzo para cuando la pantalla se desplaza).
 */
export function useTutorialTarget(targetId) {
  const { state, registerTarget, unregisterTarget } = useContext(TutorialContext);
  const ref = useRef(null);
  const { width, height } = useWindowDimensions();
  const isCurrent = currentStep(state)?.targetId === targetId;

  const measure = useCallback(() => {
    const node = ref.current;
    if (!targetId || !node?.measureInWindow) return;
    node.measureInWindow((x, y, w, h) => {
      if (w > 0 && h > 0) registerTarget(targetId, { x, y, width: w, height: h });
    });
  }, [targetId, registerTarget]);

  useEffect(() => {
    measure();
  }, [measure, width, height, isCurrent]);

  useEffect(() => {
    if (!isCurrent) return undefined;
    const timer = setInterval(measure, 500);
    return () => clearInterval(timer);
  }, [isCurrent, measure]);

  useEffect(() => () => unregisterTarget(targetId), [targetId, unregisterTarget]);

  return { ref, onLayout: measure };
}
