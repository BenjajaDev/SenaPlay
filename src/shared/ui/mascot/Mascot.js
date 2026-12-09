import { useEffect, useRef, useState } from 'react';
import { Animated, Image, StyleSheet, View } from 'react-native';
import useReducedMotion from '../../../core/a11y/useReducedMotion';
import { useAppTheme } from '../../theme/ThemeProvider';
import { popIn } from '../motion/animations';

// Gesti, el loro tricahue. Las ilustraciones son PNG con halo blanco, así que
// sirven igual en tema claro y oscuro (los colores fijos viven en
// `mascotColors`). RN exige `require` estáticos: por eso el mapa explícito.
const POSES = {
  saluda: {
    abierto: require('../../../../assets/mascota/gesti_saluda.png'),
    parpadeo: require('../../../../assets/mascota/gesti_saluda_parpadeo.png'),
  },
  senala: {
    abierto: require('../../../../assets/mascota/gesti_senala.png'),
    parpadeo: require('../../../../assets/mascota/gesti_senala_parpadeo.png'),
  },
  celebra: {
    abierto: require('../../../../assets/mascota/gesti_celebra.png'),
    parpadeo: require('../../../../assets/mascota/gesti_celebra_parpadeo.png'),
  },
  piensa: {
    abierto: require('../../../../assets/mascota/gesti_piensa.png'),
    parpadeo: require('../../../../assets/mascota/gesti_piensa_parpadeo.png'),
  },
};

export const MASCOT_POSES = Object.keys(POSES);

// Parpadeo: ojos cerrados ~120 ms cada 3–5 s, con intervalo al azar para que no
// se sienta mecánico.
const BLINK_MS = 120;
const BLINK_MIN_GAP = 3000;
const BLINK_MAX_GAP = 5000;

/**
 * Mascota de SeñaPlay.
 *
 * - `pose`: 'saluda' | 'senala' | 'celebra' | 'piensa'.
 * - `mirrored`: espeja en horizontal (para apuntar a la izquierda).
 * - `animated`: flotación suave, parpadeo y "pop" al cambiar de pose. Con
 *   "reducir movimiento" activo (o `animated={false}`) queda la imagen quieta.
 * - `decorative`: la oculta al lector de pantalla (cuando solo adorna y el
 *   texto de al lado ya dice todo). Por defecto se anuncia como imagen.
 *
 * Nunca la uses para enseñar una seña: las señas se muestran con video real.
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
  const images = POSES[pose] ?? POSES.saluda;

  const [blinking, setBlinking] = useState(false);
  const float = useRef(new Animated.Value(0)).current;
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

  // Parpadeo: un temporizador encadenado; el cleanup limpia el que esté vivo.
  useEffect(() => {
    if (!moves) {
      setBlinking(false);
      return undefined;
    }
    let timer;
    const wait = () => {
      timer = setTimeout(() => {
        setBlinking(true);
        timer = setTimeout(() => {
          setBlinking(false);
          wait();
        }, BLINK_MS);
      }, BLINK_MIN_GAP + Math.random() * (BLINK_MAX_GAP - BLINK_MIN_GAP));
    };
    wait();
    return () => clearTimeout(timer);
  }, [moves]);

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

  const amplitude = Math.max(2, Math.min(4, size * 0.03));
  const translateY = float.interpolate({ inputRange: [0, 1], outputRange: [-amplitude, amplitude] });
  const scale = pop.interpolate({ inputRange: [0, 1], outputRange: [0.9, 1] });
  const opacity = pop.interpolate({ inputRange: [0, 0.5], outputRange: [0.4, 1], extrapolate: 'clamp' });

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
      <Animated.View style={{ width: size, height: size, opacity, transform: [{ translateY }, { scale }] }}>
        <Image
          testID="mascot-open"
          source={images.abierto}
          style={{ width: size, height: size, opacity: blinking ? 0 : 1 }}
          resizeMode="contain"
          fadeDuration={0}
        />
        {/* Los ojos cerrados van apilados, ya decodificados, para que parpadear no re-cargue la imagen. */}
        <Image
          testID="mascot-blink"
          source={images.parpadeo}
          style={[StyleSheet.absoluteFill, { opacity: blinking ? 1 : 0 }]}
          resizeMode="contain"
          fadeDuration={0}
        />
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  mirrored: { transform: [{ scaleX: -1 }] },
});
