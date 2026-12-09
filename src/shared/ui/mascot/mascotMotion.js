import { Animated, Easing } from 'react-native';

// Movimiento idle de Gesti por pose. Todo corre en el hilo nativo: cada pose
// maneja un único Animated.Value `act` (0..1) y las propiedades salen de
// interpolaciones muestreadas, así que no hay setState por cuadro.

const STEPS = 40;

const EASE = {
  lin: (t) => t,
  in: (t) => t * t,
  out: (t) => 1 - (1 - t) * (1 - t),
  io: (t) => (1 - Math.cos(Math.PI * t)) / 2,
};

/**
 * Valor en `t` de una lista de keyframes `[t, valor, curva]`. La curva
 * ('in' | 'out' | 'io' | 'lin') es la del tramo que llega a ese keyframe.
 */
export function sampleFrames(frames, t) {
  if (t <= frames[0][0]) return frames[0][1];
  for (let i = 1; i < frames.length; i += 1) {
    const [t1, v1, curve = 'io'] = frames[i];
    const [t0, v0] = frames[i - 1];
    if (t <= t1) return v0 + (v1 - v0) * EASE[curve]((t - t0) / (t1 - t0));
  }
  return frames[frames.length - 1][1];
}

/** `value` (0..1) → f(t), muestreada en STEPS tramos (curvas suaves, sin JS por cuadro). */
export function interpolateFn(value, fn, unit = '') {
  const inputRange = [];
  const outputRange = [];
  for (let i = 0; i <= STEPS; i += 1) {
    const t = i / STEPS;
    inputRange.push(t);
    outputRange.push(unit ? `${Number(fn(t).toFixed(3))}${unit}` : Number(fn(t).toFixed(3)));
  }
  return value.interpolate({ inputRange, outputRange });
}

const interpolateFrames = (value, frames, unit) => interpolateFn(value, (t) => sampleFrames(frames, t), unit);

// Rotación y salto: amplitudes pequeñas, siempre desde los pies (transformOrigin del contenedor).
const WAVE_DEGREES = 3;
const THINK_DEGREES = 2;
const HOP_HEIGHT = 0.07; // de `size`
const PUSH_DISTANCE = 0.025; // de `size`

/**
 * Movimiento de una pose.
 * Devuelve `{ transform, loop }`: `transform` va en el Animated.View de la pose y
 * `loop()` crea la animación en bucle (quien llama la inicia y la detiene).
 * Las esperas son < 3 s a propósito: el parpadeo usa esperas de 3 a 6 s.
 */
export function createPoseMotion(pose, act, size, motion) {
  const linear = Easing.linear;
  switch (pose) {
    case 'celebra': {
      const rise = size * HOP_HEIGHT;
      const y = [[0, 0], [0.12, size * 0.012, 'io'], [0.42, -rise, 'out'], [0.68, 0, 'in'], [0.78, size * 0.006, 'out'], [1, 0, 'io']];
      const sy = [[0, 1], [0.12, 0.95, 'io'], [0.42, 1.04, 'out'], [0.68, 1.02, 'in'], [0.78, 0.92, 'out'], [1, 1, 'io']];
      const sx = [[0, 1], [0.12, 1.04, 'io'], [0.42, 0.98, 'out'], [0.68, 0.99, 'in'], [0.78, 1.06, 'out'], [1, 1, 'io']];
      return {
        transform: [{ translateY: interpolateFrames(act, y) }, { scaleX: interpolateFrames(act, sx) }, { scaleY: interpolateFrames(act, sy) }],
        // Saltito cada ~2 s: 900 ms de salto + 1,1 s de espera.
        loop: () =>
          Animated.loop(
            Animated.sequence([
              Animated.delay(1100),
              Animated.timing(act, { toValue: 1, duration: motion.duration.celebration, easing: linear, useNativeDriver: true }),
            ]),
          ),
      };
    }
    case 'piensa':
      return {
        // Inclinación lenta de lado a lado (de -2° a 2°).
        transform: [{ rotate: interpolateFn(act, (t) => (t * 2 - 1) * THINK_DEGREES, 'deg') }],
        loop: () =>
          Animated.loop(
            Animated.sequence([
              Animated.timing(act, { toValue: 1, duration: motion.duration.celebration * 3, easing: motion.easing.standard, useNativeDriver: true }),
              Animated.timing(act, { toValue: 0, duration: motion.duration.celebration * 3, easing: motion.easing.standard, useNativeDriver: true }),
            ]),
          ),
      };
    case 'senala':
      return {
        // Empuje corto hacia donde apunta (derecha; el espejo del contenedor lo invierte solo).
        transform: [{ translateX: act.interpolate({ inputRange: [0, 1], outputRange: [0, size * PUSH_DISTANCE] }) }],
        loop: () =>
          Animated.loop(
            Animated.sequence([
              Animated.delay(2200),
              Animated.timing(act, { toValue: 1, duration: motion.duration.base, easing: motion.easing.enter, useNativeDriver: true }),
              Animated.timing(act, { toValue: 0, duration: motion.duration.slow * 1.4, easing: motion.easing.standard, useNativeDriver: true }),
            ]),
          ),
      };
    case 'saluda':
    default:
      return {
        // Ráfaga de dos balanceos (±3°) con envolvente suave y luego quieta.
        transform: [{ rotate: interpolateFn(act, (t) => WAVE_DEGREES * Math.sin(Math.PI * t) * Math.sin(Math.PI * 4 * t), 'deg') }],
        loop: () =>
          Animated.loop(
            Animated.sequence([
              Animated.delay(2400),
              Animated.timing(act, { toValue: 1, duration: motion.duration.celebration * 1.5, easing: linear, useNativeDriver: true }),
            ]),
          ),
      };
  }
}
