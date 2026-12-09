import { Ionicons } from '@expo/vector-icons';
import { useEffect, useMemo, useRef, useState } from 'react';
import { LinearGradient } from 'expo-linear-gradient';
import { Animated, StyleSheet, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import announce from '../../../core/a11y/announce';
import useReducedMotion from '../../../core/a11y/useReducedMotion';
import { AppText, Button, FadeInView, SpeechBubble } from '../../../shared/ui';
import { useAppTheme } from '../../../shared/theme/ThemeProvider';
import { EVENT_FALLBACK_MS } from '../domain/tutorialMachine';
import defaultRenderMascot from './mascotSlot';

const HOLE_PADDING = 6; // aire entre el elemento y el borde del recorte
const CARD_ESTIMATE = 230; // alto aproximado de la tarjeta, para decidir arriba/abajo
const MASCOT_SIZE = 72;
const MASCOT_SIZE_TIGHT = 52;

/**
 * Globo de ayuda sobre la pantalla. Dos modos según el paso:
 *
 *  - 'tap'    atenúa todo (el fondo no recibe toques) y se avanza con el botón.
 *  - evento   deja pasar los toques al elemento resaltado: la persona hace la
 *             acción real y el juego avisa con `emitTutorialEvent`.
 *
 * Sin rectángulo del blanco se muestra una tarjeta centrada (paso tap) o
 * pegada abajo sin atenuar nada (paso de evento). La atenuación son 4
 * rectángulos alrededor del blanco + un aro: sin SVG ni máscaras.
 *
 * El mensaje va en un globo de diálogo de Gesti (`SpeechBubble`: borde y colita
 * de marca) con Gesti al lado; la colita apunta a Gesti y se espeja con ella.
 *
 * Fluidez: la atenuación es una capa estable que solo aparece (fundido) al
 * pasar de «sin atenuar» a «atenuado»; entre pasos solo se mueve el recorte y
 * cambia la tarjeta, que se monta de nuevo por paso (fundido + deslizamiento
 * corto desde opacidad 0, sin parpadeo del paso anterior). Si el paso tiene
 * blanco y aún no se mide (`pending`), la tarjeta espera en vez de aparecer
 * centrada y saltar.
 *
 * Salida de los pasos de evento: pasado EVENT_FALLBACK_MS la pista «Hazlo para
 * seguir» se cambia por el botón «Seguir» (`onContinue`), para que nadie quede
 * atascado si el juego nunca emite el evento.
 *
 * Presentacional: el estado vive en TutorialProvider.
 *
 * Props: step { id, text, pose, completeOn, cta, index, total, isLast },
 * rect {x,y,width,height}|null, pending, onNext, onContinue, onSkip, renderMascot.
 */
export default function CoachMark({ step, rect, pending = false, onNext, onContinue, onSkip, renderMascot = defaultRenderMascot }) {
  const theme = useAppTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const insets = useSafeAreaInsets();
  const { width, height, fontScale } = useWindowDimensions();
  const reducedMotion = useReducedMotion();
  const dim = useRef(new Animated.Value(0)).current;

  const isTap = step.completeOn === 'tap';
  // Letra grande o pantalla baja: Gesti se achica y la tarjeta se considera más alta.
  const tight = fontScale > 1.3 || height < 640;
  const mascotSize = tight ? MASCOT_SIZE_TIGHT : MASCOT_SIZE;
  const cardEstimate = CARD_ESTIMATE * Math.max(1, 1 + (fontScale - 1) * 0.6);

  const hole = rect
    ? {
        x: Math.max(0, rect.x - HOLE_PADDING),
        y: Math.max(0, rect.y - HOLE_PADDING),
        width: rect.width + HOLE_PADDING * 2,
        height: rect.height + HOLE_PADDING * 2,
      }
    : null;

  // Se atenúa en pasos tap y en los de evento con recorte. La capa se queda
  // fija entre pasos atenuados: solo se anima cuando aparece.
  const showDim = isTap || Boolean(hole);
  useEffect(() => {
    if (!showDim) {
      dim.setValue(0);
      return undefined;
    }
    if (reducedMotion) {
      dim.setValue(1);
      return undefined;
    }
    const animation = Animated.timing(dim, {
      toValue: 1,
      duration: theme.motion.duration.fast,
      easing: theme.motion.easing.enter,
      useNativeDriver: true,
    });
    animation.start();
    return () => animation.stop();
  }, [showDim, reducedMotion, dim, theme]);

  // La tarjeta va bajo el blanco si cabe; si no, encima. Sin blanco: centrada
  // (tap) o abajo, sobre la barra de navegación (evento).
  let cardPosition;
  if (hole) {
    const spaceBelow = height - insets.bottom - (hole.y + hole.height);
    const spaceAbove = hole.y - insets.top;
    if (spaceBelow >= cardEstimate) cardPosition = { top: hole.y + hole.height + theme.spacing.md };
    else if (spaceAbove >= cardEstimate) cardPosition = { bottom: height - hole.y + theme.spacing.md };
    // Blanco enorme (ej. el tablero de Memoria): no cabe ni arriba ni abajo, la
    // tarjeta se apoya abajo y el resto del blanco sigue a la vista.
    else cardPosition = { bottom: insets.bottom + theme.spacing.md };
  } else if (step.placement === 'top') {
    cardPosition = { top: insets.top + theme.spacing.sm };
  } else if (step.placement === 'bottom') {
    cardPosition = { bottom: insets.bottom + theme.spacing.md };
  } else if (isTap) {
    cardPosition = { top: Math.max(insets.top + theme.spacing.lg, (height - cardEstimate) / 2) };
  } else {
    cardPosition = { bottom: insets.bottom + 88 };
  }

  // Al señalar, Gesti mira hacia el blanco: su ala apunta a la derecha, así que
  // si el elemento está a la izquierda se espeja y pasa al lado derecho de la
  // tarjeta. Sin blanco, o con otras poses, no se espeja.
  const pointsLeft = step.pose === 'senala' && hole ? hole.x + hole.width / 2 < width / 2 : false;
  // Estas tarjetas flotan sobre pantallas de juego donde hay señas (video o mano guía): ahí
  // nada se mueve solo, así que Gesti va quieta. En el onboarding sí se anima.
  const mascot = renderMascot({ pose: step.pose, mirrored: pointsLeft, size: mascotSize, animated: false });

  return (
    <View
      testID="coach-mark"
      style={styles.root}
      pointerEvents="box-none"
      // En pasos de evento la persona debe poder llegar al elemento resaltado.
      accessibilityViewIsModal={isTap}
    >
      <Animated.View style={[StyleSheet.absoluteFill, { opacity: dim }]} pointerEvents={showDim ? 'box-none' : 'none'}>
        {hole ? (
          <>
            <View style={[styles.dim, { top: 0, left: 0, width, height: hole.y }]} />
            <View style={[styles.dim, { top: hole.y + hole.height, left: 0, width, bottom: 0 }]} />
            <View style={[styles.dim, { top: hole.y, left: 0, width: hole.x, height: hole.height }]} />
            <View style={[styles.dim, { top: hole.y, left: hole.x + hole.width, right: 0, height: hole.height }]} />
            {/* En pasos tap el recorte también bloquea; en los de evento deja pasar el toque. */}
            {isTap ? <View style={{ position: 'absolute', top: hole.y, left: hole.x, width: hole.width, height: hole.height }} /> : null}
            <View
              testID="coach-mark-ring"
              pointerEvents="none"
              style={[styles.ring, { top: hole.y, left: hole.x, width: hole.width, height: hole.height }]}
            />
          </>
        ) : isTap ? (
          <View style={[StyleSheet.absoluteFill, styles.dim]} />
        ) : null}
      </Animated.View>

      {/* Con blanco aún sin medir la tarjeta espera (la atenuación ya está): así no salta al llegar el recorte. */}
      {pending ? null : (
        <CoachCard
          key={step.id}
          step={step}
          isTap={isTap}
          position={cardPosition}
          mirrored={pointsLeft}
          mascot={mascot}
          mascotSize={mascotSize}
          styles={styles}
          onNext={onNext}
          onContinue={onContinue}
          onSkip={onSkip}
        />
      )}
    </View>
  );
}

/**
 * Tarjeta de un paso. Se monta de nuevo en cada paso (key): su opacidad nace en 0,
 * así el contenido del paso anterior nunca se ve un cuadro de más. Es dueña del
 * anuncio al lector de pantalla y del plazo tras el cual un paso de evento ofrece «Seguir».
 */
function CoachCard({ step, isTap, position, mirrored, mascot, mascotSize, styles, onNext, onContinue, onSkip }) {
  const theme = useAppTheme();
  const reducedMotion = useReducedMotion();
  const appear = useRef(new Animated.Value(0)).current;
  const [canContinue, setCanContinue] = useState(false);
  const nextLabel = step.cta || (step.isLast ? '¡Listo!' : 'Siguiente');

  // Entrada: fundido + deslizamiento corto; con «reducir movimiento», al instante.
  useEffect(() => {
    if (reducedMotion) {
      appear.setValue(1);
      return undefined;
    }
    const animation = Animated.timing(appear, {
      toValue: 1,
      duration: theme.motion.duration.base,
      easing: theme.motion.easing.enter,
      useNativeDriver: true,
    });
    animation.start();
    return () => animation.stop();
  }, [reducedMotion, appear, theme]);

  // El lector de pantalla recibe lo mismo que se ve, sin mover el foco.
  useEffect(() => {
    announce(`Paso ${step.index + 1} de ${step.total}. ${step.text}`);
  }, [step.index, step.total, step.text]);

  // Salida de los pasos de evento: si no pasa nada en un rato, se ofrece «Seguir».
  useEffect(() => {
    if (isTap) return undefined;
    const timer = setTimeout(() => {
      setCanContinue(true);
      announce('¿Te cuesta? Toca Seguir para pasar al siguiente paso');
    }, EVENT_FALLBACK_MS);
    return () => clearTimeout(timer);
  }, [isTap]);

  return (
    <Animated.View
      testID="coach-mark-card"
      pointerEvents="auto"
      style={[
        styles.card,
        position,
        mirrored ? styles.rowReverse : styles.row,
        {
          opacity: appear,
          transform: [{ translateY: appear.interpolate({ inputRange: [0, 1], outputRange: [reducedMotion ? 0 : 12, 0] }) }],
        },
      ]}
    >
      {mascot ? <View style={[styles.mascot, { width: mascotSize, height: mascotSize }]}>{mascot}</View> : null}
      {/* La colita sale del lado de Gesti: izquierda normalmente, derecha si Gesti va espejada. */}
      <SpeechBubble
        testID="coach-mark-bubble"
        tail={mascot ? (mirrored ? 'right' : 'left') : 'none'}
        tailOffset={Math.round(mascotSize * 0.45) - 8}
        style={styles.flex}
      >
        <LinearGradient {...theme.gradients.brand} style={styles.progressPill}>
          <AppText variant="caption" tone="inverse" testID="coach-mark-progress">
            {`Paso ${step.index + 1} de ${step.total}`}
          </AppText>
        </LinearGradient>
        <AppText variant="heading" style={styles.text} testID="coach-mark-text" accessibilityRole="header">
          {step.text}
        </AppText>

        {isTap ? (
          <Button label={nextLabel} onPress={onNext} haptic testID="coach-mark-next" />
        ) : canContinue ? (
          // Reemplaza a la pista (alto parecido): la tarjeta no salta.
          <FadeInView distance={0} duration={theme.motion.duration.fast}>
            <Button
              label="Seguir"
              variant="secondary"
              icon="arrow-forward"
              iconPosition="right"
              onPress={onContinue}
              accessibilityLabel="Seguir con el siguiente paso"
              testID="coach-mark-continue"
            />
          </FadeInView>
        ) : (
          <View style={styles.hint}>
            <Ionicons name="hand-left-outline" size={18} color={theme.colors.primary} />
            <AppText variant="label" tone="brand">
              Hazlo para seguir
            </AppText>
          </View>
        )}

        <Button label="Saltar tutorial" variant="ghost" onPress={onSkip} testID="coach-mark-skip" />
      </SpeechBubble>
    </Animated.View>
  );
}

function createStyles(theme) {
  const { colors, spacing, radius } = theme;
  return StyleSheet.create({
    // Por encima de todo: zIndex para iOS/web y elevation para Android.
    root: { ...StyleSheet.absoluteFillObject, zIndex: 1000, elevation: 1000 },
    flex: { flex: 1 },
    dim: { position: 'absolute', backgroundColor: colors.overlay },
    ring: {
      position: 'absolute',
      borderWidth: 3,
      borderColor: colors.focusRing,
      borderRadius: radius.md,
    },
    card: {
      position: 'absolute',
      left: spacing.lg,
      right: spacing.lg,
      maxWidth: 440,
      alignItems: 'flex-start',
      gap: spacing.lg, // deja sitio a la colita del globo, que sobresale ~11 px
    },
    row: { flexDirection: 'row' },
    rowReverse: { flexDirection: 'row-reverse' },
    mascot: { alignItems: 'center', justifyContent: 'center' },
    // Etiqueta de progreso con el degradé de marca; el texto (no solo el color) dice el paso.
    progressPill: {
      alignSelf: 'flex-start',
      borderRadius: radius.pill,
      paddingHorizontal: spacing.md,
      paddingVertical: spacing.xxs,
    },
    // ≥ 18 pt; el tamaño de letra del usuario se suma a nivel global.
    text: { fontSize: 18, lineHeight: 26 },
    hint: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: spacing.sm,
      minHeight: 44,
      backgroundColor: colors.primarySoft,
      borderRadius: radius.md,
    },
  });
}
