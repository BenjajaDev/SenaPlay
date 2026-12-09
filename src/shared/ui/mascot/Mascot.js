import { useEffect, useMemo, useRef } from 'react';
import { Animated, Easing, Image, StyleSheet, View } from 'react-native';
import useReducedMotion from '../../../core/a11y/useReducedMotion';
import { useAppTheme } from '../../theme/ThemeProvider';
import { breathe, popIn } from '../motion/animations';
import { createPoseMotion } from './mascotMotion';
import { getEyelids, getFloor } from './mascotMeta';

// Gesti, el loro tricahue. Las ilustraciones son PNG pintados con fondo
// transparente, así que sirven igual en tema claro y oscuro. RN exige
// `require` estáticos: por eso el mapa explícito.
const POSES = {
  saluda: require('../../../../assets/mascota/gesti_saluda.png'),
  senala: require('../../../../assets/mascota/gesti_senala.png'),
  celebra: require('../../../../assets/mascota/gesti_celebra.png'),
  piensa: require('../../../../assets/mascota/gesti_piensa.png'),
};

export const MASCOT_POSES = Object.keys(POSES);

// Parpadeo: los párpados bajan y suben en ~140 ms, cada 3–6 s al azar y a veces
// doble, para que no se sienta mecánico.
const BLINK_HALF_MS = 70;
const BLINK_MIN_GAP = 3000;
const BLINK_MAX_GAP = 6000;
const DOUBLE_BLINK_CHANCE = 0.2;
const DOUBLE_BLINK_GAP = 90;
// El párpado es un poco más grande que el ojo medido para tapar su contorno.
export const LID_GROW = 1.14;
// Respiración: sube ~1,5 % de alto y se afina apenas en ancho.
const BREATH_HEIGHT = 1.015;
const BREATH_WIDTH = 0.9925;

/**
 * Mascota de SeñaPlay.
 *
 * - `pose`: 'saluda' | 'senala' | 'celebra' | 'piensa'.
 * - `mirrored`: espeja en horizontal (para apuntar a la izquierda). Los
 *   párpados y el empuje de `senala` viven dentro del espejo, así que se
 *   invierten con la imagen.
 * - `animated`: respiración, flotación, movimiento propio de la pose, parpadeo
 *   y "pop" al cambiar de pose. Con "reducir movimiento" activo (o
 *   `animated={false}`) queda la imagen quieta, sin párpados.
 * - `decorative`: la oculta al lector de pantalla (cuando solo adorna y el
 *   texto de al lado ya dice todo). Por defecto se anuncia como imagen.
 *
 * El parpadeo usa `assets/mascota/gesti_meta.json`; una pose sin ojos en el meta
 * (o sin meta) no parpadea.
 *
 * Nunca la uses para enseñar una seña: las señas se muestran con video real.
 * Y en la pantalla de una seña no debe moverse sola: ahí va `animated={false}`.
 */
export default function Mascot({
  pose = 'saluda',
  size = 120,
  mirrored = false,
  animated = true,
  decorative = false,
  accessibilityLabel = 'Gesti, el loro tricahue de SeñaPlay',
  style,
}) {
  const { motion } = useAppTheme();
  const reducedMotion = useReducedMotion();
  const moves = animated && !reducedMotion;
  const source = POSES[pose] ?? POSES.saluda;
  const lids = getEyelids(pose);
  const hasLids = moves && lids !== null;

  const float = useRef(new Animated.Value(0)).current;
  const breath = useRef(new Animated.Value(0)).current;
  const act = useRef(new Animated.Value(0)).current;
  const lid = useRef(new Animated.Value(0)).current;
  const pop = useRef(new Animated.Value(1)).current;
  const previousPose = useRef(pose);

  // Flotación: sube y baja unos pocos px, lenta y en loop; se detiene al
  // desmontar o al activar reducir movimiento.
  useEffect(() => {
    if (!moves) {
      float.setValue(0);
      return undefined;
    }
    const half = motion.duration.celebration * 2;
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(float, { toValue: 1, duration: half, easing: motion.easing.standard, useNativeDriver: true }),
        Animated.timing(float, { toValue: 0, duration: half, easing: motion.easing.standard, useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [moves, float, motion]);

  // Respiración: más lenta que la flotación para que no se sincronicen.
  useEffect(() => {
    if (!moves) {
      breath.setValue(0);
      return undefined;
    }
    const loop = breathe(breath, 0, 1, motion.duration.celebration * 2.4);
    loop.start();
    return () => loop.stop();
  }, [moves, breath, motion]);

  // Movimiento propio de la pose (balanceo, saltito, inclinación, empuje).
  const poseMotion = useMemo(() => createPoseMotion(pose, act, size, motion), [pose, act, size, motion]);
  useEffect(() => {
    if (!moves) {
      act.setValue(0);
      return undefined;
    }
    const loop = poseMotion.loop();
    loop.start();
    return () => {
      loop.stop();
      act.setValue(0);
    };
  }, [moves, poseMotion, act]);

  // Parpadeo: un temporizador encadenado; el cleanup limpia el que esté vivo y
  // detiene el parpadeo en curso.
  useEffect(() => {
    if (!hasLids) {
      lid.setValue(0);
      return undefined;
    }
    let timer;
    let running;
    const close = () => Animated.timing(lid, { toValue: 1, duration: BLINK_HALF_MS, easing: Easing.in(Easing.quad), useNativeDriver: true });
    const open = () => Animated.timing(lid, { toValue: 0, duration: BLINK_HALF_MS, easing: Easing.out(Easing.quad), useNativeDriver: true });
    const wait = () => {
      timer = setTimeout(() => {
        const double = Math.random() < DOUBLE_BLINK_CHANCE;
        running = Animated.sequence([close(), open(), ...(double ? [Animated.delay(DOUBLE_BLINK_GAP), close(), open()] : [])]);
        running.start(({ finished }) => {
          if (finished) wait();
        });
      }, BLINK_MIN_GAP + Math.random() * (BLINK_MAX_GAP - BLINK_MIN_GAP));
    };
    wait();
    return () => {
      clearTimeout(timer);
      running?.stop();
      lid.setValue(0);
    };
  }, [hasLids, pose, lid]);

  // Pop al cambiar de pose (no al montar: la pantalla ya entra con su propio
  // fade). Un pop corto, con rebote leve, porque la pose cambia pocas veces.
  useEffect(() => {
    if (previousPose.current === pose) return undefined;
    previousPose.current = pose;
    if (!moves) {
      pop.setValue(1);
      return undefined;
    }
    pop.setValue(0);
    const animation = popIn(pop, motion.duration.base);
    animation.start();
    return () => animation.stop();
  }, [pose, moves, pop, motion]);

  const amplitude = Math.max(1.5, Math.min(3, size * 0.02));
  const translateY = float.interpolate({ inputRange: [0, 1], outputRange: [-amplitude, amplitude] });
  const scale = pop.interpolate({ inputRange: [0, 1], outputRange: [0.9, 1] });
  const opacity = pop.interpolate({ inputRange: [0, 0.5], outputRange: [0.4, 1], extrapolate: 'clamp' });
  const breathX = breath.interpolate({ inputRange: [0, 1], outputRange: [1, BREATH_WIDTH] });
  const breathY = breath.interpolate({ inputRange: [0, 1], outputRange: [1, BREATH_HEIGHT] });

  // Todo gira y se estira desde los pies, no desde el centro del lienzo.
  const feet = `50% ${(getFloor() * 100).toFixed(1)}%`;
  const box = { width: size, height: size, transformOrigin: feet };

  return (
    <View
      accessible={!decorative}
      accessibilityRole={decorative ? undefined : 'image'}
      accessibilityLabel={decorative ? undefined : accessibilityLabel}
      importantForAccessibility={decorative ? 'no-hide-descendants' : 'auto'}
      accessibilityElementsHidden={decorative}
      testID="mascot"
      style={[{ width: size, height: size }, mirrored && styles.mirrored, style]}
    >
      <Animated.View testID="mascot-float" style={[box, { opacity, transform: [{ translateY }, { scale }] }]}>
        <Animated.View testID="mascot-pose" style={[box, { transform: poseMotion.transform }]}>
          <Animated.View testID="mascot-breath" style={[box, { transform: [{ scaleX: breathX }, { scaleY: breathY }] }]}>
            <Image testID="mascot-image" source={source} style={{ width: size, height: size }} resizeMode="contain" fadeDuration={0} />
            {hasLids &&
              lids.eyes.map((eye, index) => {
                const width = eye.rx * 2 * LID_GROW * size;
                const height = eye.ry * 2 * LID_GROW * size;
                return (
                  <Animated.View
                    // Posiciones en % del lienzo: la imagen y los párpados comparten el mismo cuadro.
                    key={index}
                    testID={`mascot-lid-${index}`}
                    pointerEvents="none"
                    style={[
                      styles.lid,
                      {
                        left: `${((eye.cx - eye.rx * LID_GROW) * 100).toFixed(2)}%`,
                        top: `${((eye.cy - eye.ry * LID_GROW) * 100).toFixed(2)}%`,
                        width,
                        height,
                        backgroundColor: lids.color,
                        borderBottomColor: lids.edge,
                        borderBottomWidth: Math.max(1, size * 0.008),
                        // El párpado baja desde arriba: anclado al borde superior del ojo.
                        transformOrigin: '50% 0%',
                        transform: [{ scaleY: lid }],
                      },
                    ]}
                  />
                );
              })}
          </Animated.View>
        </Animated.View>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  mirrored: { transform: [{ scaleX: -1 }] },
  lid: { position: 'absolute', borderRadius: '50%' },
});
