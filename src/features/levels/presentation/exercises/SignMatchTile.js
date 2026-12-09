import { Ionicons } from "@expo/vector-icons";
import { useMemo } from "react";
import { StyleSheet, Text, View } from "react-native";
import haptics from '../../../../core/feedback/haptics';
import { useAppTheme } from "../../../../shared/theme/ThemeProvider";
import SignImage from "../../../signs/presentation/SignImage";
import { useSignNameHint } from "../../../signs/presentation/SignNameHint";
import OptionTile from "./OptionTile";

/** Borde (2) + relleno (4) de la casilla: el video se asienta dentro de ellos. */
const INSET = 6;

/**
 * Casilla de una seña para emparejar con palabras. Sus capas son HERMANAS:
 *   1. la casilla (OptionTile): un hueco del tamaño del video; un toque en
 *      cualquier parte la elige, y mantener presionado
 *      muestra el nombre de la seña;
 *   2. el video: tocarlo elige la casilla y lo reproduce; el ■ de su esquina lo detiene;
 *   3. la insignia con el número (✓ si está elegida o emparejada), solo visual.
 */
export default function SignMatchTile({
  sign,
  number,
  state,
  disabled,
  matched,
  onPress,
  videoSize,
}) {
  const theme = useAppTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const { showSignName } = useSignNameHint();
  const choose = () => {
    haptics.selection();
    onPress();
  };
  const marked = state === "selected" || matched;

  return (
    <View style={styles.cell}>
      <OptionTile
        state={state}
        disabled={disabled}
        onPress={onPress}
        onLongPress={() => showSignName(sign)}
        accessibilityLabel={
          matched ? `Seña ${number}, emparejada` : `Elegir la seña ${number}`
        }
        accessibilityHint="Mantén presionado para ver su nombre"
        style={styles.tile}
      >
        <View style={{ width: videoSize, height: videoSize }} />
      </OptionTile>

      <View pointerEvents="box-none" style={styles.media}>
        <SignImage
          signKey={sign}
          size={videoSize}
          rounded={theme.radius.md}
          variant="card"
          onPress={disabled ? undefined : choose}
          accessibilityName={`Seña ${number}`}
        />
      </View>

      <View
        pointerEvents="none"
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        style={[styles.badge, marked && styles.badgeMarked]}
      >
        {marked ? (
          <Ionicons
            name="checkmark-circle"
            size={16}
            color={theme.colors.primaryContrast}
          />
        ) : null}
        <Text
          maxFontSizeMultiplier={1.2}
          style={[styles.badgeText, marked && styles.badgeTextMarked]}
        >
          {number}
        </Text>
      </View>
    </View>
  );
}

function createStyles(theme) {
  const { colors, spacing, radius, typography } = theme;
  return StyleSheet.create({
    cell: { flex: 1, position: "relative" },
    tile: {
      padding: spacing.xs,
      paddingHorizontal: spacing.xs,
      paddingVertical: spacing.xs,
    },
    media: {
      position: "absolute",
      top: INSET,
      left: 0,
      right: 0,
      alignItems: "center",
    },
    badge: {
      position: "absolute",
      top: INSET + spacing.xs,
      left: INSET + spacing.xs,
      minWidth: 24,
      minHeight: 24,
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      gap: spacing.xxs,
      paddingHorizontal: spacing.xs,
      borderRadius: radius.pill,
      backgroundColor: colors.surfaceRaised,
      borderWidth: 1,
      borderColor: colors.border,
    },
    badgeMarked: {
      backgroundColor: colors.primary,
      borderColor: colors.primary,
    },
    badgeText: { ...typography.label, color: colors.textPrimary },
    badgeTextMarked: { color: colors.primaryContrast },
  });
}
