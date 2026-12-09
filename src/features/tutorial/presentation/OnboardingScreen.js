import { Ionicons } from '@expo/vector-icons';
import { useEffect, useMemo, useState } from 'react';
import { Image, Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import announce from '../../../core/a11y/announce';
import haptics from '../../../core/feedback/haptics';
import { AppText, Button, FadeInView } from '../../../shared/ui';
import { useAppTheme } from '../../../shared/theme/ThemeProvider';
import { currentStep, isLastStep, stepCount } from '../domain/tutorialMachine';
import { ONBOARDING_EVENTS, ONBOARDING_ID } from '../domain/tutorialScripts';
import { useTutorialContext } from './TutorialProvider';

// Dos fotos del alfabeto: la correcta (A) y una distinta (L). Se muestran con
// la correcta a la derecha para que no sea siempre «la primera».
const CHOICES = [
  { id: 'L', label: 'Opción 1: una seña', source: require('../../../../assets/Alfabeto/L.png'), correct: false },
  { id: 'A', label: 'Opción 2: una seña', source: require('../../../../assets/Alfabeto/A.png'), correct: true },
];

const DESTINATIONS = [
  { id: 'levels', label: 'Niveles', icon: 'layers-outline' },
  { id: 'games', label: 'Juegos', icon: 'game-controller-outline' },
];

/**
 * Tamaño de Gesti según el espacio: grande (~180) en teléfonos altos, y se
 * achica en pantallas bajas (≈360×640) o con letra grande, para que el globo y
 * los botones no se salgan. En los pasos con opciones se achica un poco más.
 */
export function mascotSizeFor({ height, fontScale, interactive }) {
  let size = height >= 800 ? 180 : height >= 700 ? 150 : height >= 600 ? 112 : 88;
  if (fontScale > 1.3) size *= 0.8;
  if (fontScale > 1.8) size *= 0.8;
  if (interactive) size = Math.min(size, 120);
  return Math.max(72, Math.round(size));
}

/**
 * Bienvenida a pantalla completa (guion `onboarding`). No es un CoachMark:
 * explica el concepto, deja probar una elección con la foto de la seña y
 * termina eligiendo por dónde empezar. Se puede saltar en cualquier paso.
 *
 * `onChooseDestination('levels' | 'games')` lo navega MainAppScreen.
 */
export default function OnboardingScreen({ onChooseDestination }) {
  const theme = useAppTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const insets = useSafeAreaInsets();
  const { height, fontScale } = useWindowDimensions();
  const { state, tap, emit, skip, renderMascot } = useTutorialContext();
  const step = state.scriptId === ONBOARDING_ID ? currentStep(state) : null;
  // Resultado de la última elección en el paso interactivo: null | 'wrong' | 'correct'.
  const [pick, setPick] = useState({ id: null, result: null });

  useEffect(() => {
    if (step) announce(`Paso ${state.stepIndex + 1} de ${stepCount(state)}. ${step.text}`);
    // Solo al cambiar de paso.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step?.id]);

  if (!step) return null;

  const choose = (choice) => {
    if (pick.result === 'correct') return;
    if (choice.correct) {
      haptics.success();
      announce('¡Muy bien! Esa es la A.');
      setPick({ id: choice.id, result: 'correct' });
    } else {
      haptics.error();
      announce('Casi, ¡prueba otra vez!');
      setPick({ id: choice.id, result: 'wrong' });
    }
  };

  const goTo = (destination) => {
    haptics.selection();
    emit(ONBOARDING_EVENTS.destination);
    onChooseDestination?.(destination);
  };

  const last = isLastStep(state);
  const interactive = step.completeOn !== 'tap';
  const mascotSize = mascotSizeFor({ height, fontScale, interactive });
  const mascot = renderMascot({ pose: step.pose, mirrored: false, size: mascotSize });

  return (
    <View testID="onboarding-screen" style={styles.root} accessibilityViewIsModal>
      <ScrollView
        contentContainerStyle={[styles.content, { paddingTop: insets.top + theme.spacing.lg, paddingBottom: insets.bottom + theme.spacing.lg }]}
        showsVerticalScrollIndicator={false}
      >
        <AppText variant="label" tone="secondary" align="center" testID="onboarding-progress">
          {`Paso ${state.stepIndex + 1} de ${stepCount(state)}`}
        </AppText>

        <FadeInView key={step.id} style={styles.stepBody} distance={12}>
          {mascot ? <View style={[styles.mascot, { minHeight: mascotSize }]}>{mascot}</View> : null}
          <View style={styles.bubble}>
            <AppText variant="title" align="center" testID="onboarding-text" accessibilityRole="header" style={styles.text}>
              {step.text}
            </AppText>
          </View>

          {step.completeOn === 'tap' ? (
            <Button
              label={step.cta || (last ? '¡Listo!' : 'Siguiente')}
              onPress={tap}
              haptic
              size="lg"
              testID="onboarding-next"
            />
          ) : null}

          {step.completeOn === ONBOARDING_EVENTS.choiceCorrect ? (
            <View style={styles.choiceBlock}>
              <View style={styles.choices}>
                {CHOICES.map((choice) => {
                  const mark = pick.id === choice.id ? pick.result : null;
                  return (
                    <Pressable
                      key={choice.id}
                      testID={`onboarding-choice-${choice.id}`}
                      onPress={() => choose(choice)}
                      accessibilityRole="button"
                      accessibilityLabel={choice.label}
                      accessibilityHint="Toca la que sea la letra A"
                      accessibilityState={{ selected: Boolean(mark) }}
                      style={[
                        styles.choice,
                        mark === 'correct' && { borderColor: theme.colors.success, backgroundColor: theme.colors.successSoft },
                        mark === 'wrong' && { borderColor: theme.colors.danger, backgroundColor: theme.colors.dangerSoft },
                      ]}
                    >
                      <Image source={choice.source} style={styles.choiceImage} resizeMode="contain" accessibilityIgnoresInvertColors />
                      {mark ? (
                        <View style={styles.choiceMark}>
                          <Ionicons
                            name={mark === 'correct' ? 'checkmark-circle' : 'close-circle'}
                            size={28}
                            color={mark === 'correct' ? theme.colors.successText : theme.colors.dangerText}
                          />
                        </View>
                      ) : null}
                    </Pressable>
                  );
                })}
              </View>

              {/* Estado siempre con icono + texto, nunca solo color. */}
              {pick.result ? (
                <View style={styles.feedback} testID={`onboarding-feedback-${pick.result}`}>
                  <Ionicons
                    name={pick.result === 'correct' ? 'checkmark-circle' : 'refresh-circle'}
                    size={22}
                    color={pick.result === 'correct' ? theme.colors.successText : theme.colors.warningText}
                  />
                  <AppText variant="bodyStrong" tone={pick.result === 'correct' ? 'success' : 'warning'}>
                    {pick.result === 'correct' ? '¡Muy bien! Esa es la A.' : 'Casi, ¡prueba otra vez!'}
                  </AppText>
                </View>
              ) : null}

              {pick.result === 'correct' ? (
                <Button label="Siguiente" onPress={() => emit(ONBOARDING_EVENTS.choiceCorrect)} haptic size="lg" testID="onboarding-next" />
              ) : null}
            </View>
          ) : null}

          {step.completeOn === ONBOARDING_EVENTS.destination ? (
            <View style={styles.destinations}>
              {DESTINATIONS.map((item, index) => (
                <Button
                  key={item.id}
                  label={item.label}
                  icon={item.icon}
                  variant={index === 0 ? 'primary' : 'secondary'}
                  size="lg"
                  onPress={() => goTo(item.id)}
                  testID={`onboarding-go-${item.id}`}
                />
              ))}
            </View>
          ) : null}
        </FadeInView>

        <Button label="Saltar tutorial" variant="ghost" onPress={skip} testID="onboarding-skip" />
      </ScrollView>
    </View>
  );
}

function createStyles(theme) {
  const { colors, spacing, radius } = theme;
  return StyleSheet.create({
    // Cubre toda la app mientras dura la bienvenida.
    root: { ...StyleSheet.absoluteFillObject, zIndex: 900, elevation: 900, backgroundColor: colors.background },
    content: { flexGrow: 1, justifyContent: 'space-between', paddingHorizontal: spacing.xl, gap: spacing.lg },
    stepBody: { gap: spacing.lg, alignItems: 'stretch', justifyContent: 'center', flexGrow: 1 },
    mascot: { alignSelf: 'center', justifyContent: 'center' },
    bubble: {
      backgroundColor: colors.surfaceRaised,
      borderColor: colors.border,
      borderWidth: 1,
      borderRadius: radius.xl,
      padding: spacing.lg,
      ...theme.elevation.md,
    },
    text: { fontSize: 22, lineHeight: 30 },
    choiceBlock: { gap: spacing.md },
    choices: { flexDirection: 'row', gap: spacing.md },
    choice: {
      flex: 1,
      minHeight: 150,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.surface,
      borderColor: colors.border,
      borderWidth: 2,
      borderRadius: radius.lg,
      padding: spacing.sm,
    },
    choiceImage: { width: '100%', height: 140 },
    choiceMark: { position: 'absolute', top: spacing.xs, right: spacing.xs },
    feedback: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing.sm, minHeight: 44 },
    destinations: { gap: spacing.md },
  });
}
