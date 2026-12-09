import { Ionicons } from '@expo/vector-icons';
import { useEffect, useMemo, useState } from 'react';
import { Animated, StyleSheet, Text, View } from 'react-native';
import { useAppTheme } from '../../../shared/theme/ThemeProvider';
import { poppins } from '../../../shared/theme/fonts';
import SignClip from './SignClip';
import { useSignMedia } from './SignClipsProvider';
import { useSignNameHint } from './SignNameHint';
import useVariationSwipe from './useVariationSwipe';

// Acciones del lector de pantalla (deslizar arriba/abajo sobre la seña).
const VARIATION_ACTIONS = [
  { name: 'increment', label: 'Siguiente variación' },
  { name: 'decrement', label: 'Variación anterior' },
];

/**
 * Muestra una seña: clip con movimiento, foto o placeholder, en ese orden
 * (lo decide resolveSignMedia). Si hay clip, delega en SignClip: en cajas
 * grandes, reproductor que solo corre al tocar; en chicas, imagen fija con
 * insignia. Las pantallas que usan SignImage no cambian.
 *
 * Reemplaza al glifo tipográfico (fuente ChileanSignLanguage) que se usaba antes:
 * una fuente no puede representar señas con movimiento ni mostrar la mano real,
 * y depende de que la fuente cargue bien en todos los dispositivos.
 *
 * Cuando una seña tiene más de una foto válida (ej: variaciones de
 * configuración manual en T, X, Y), se cambia de variación ARRASTRANDO la
 * seña hacia los lados (useVariationSwipe); los puntos de abajo indican
 * cuántas hay. Nada se mueve solo: lo decide la persona. Con lector de
 * pantalla es un control ajustable (deslizar arriba/abajo).
 *
 * Mientras no existan los recursos gráficos, dibuja un placeholder que deja
 * claro qué seña va ahí (la letra) sin parecer un error de la app.
 *
 * Props:
 *   signKey  clave en el registro (ej: 'a', 'hola')
 *   label    texto a mostrar en el placeholder; por defecto signKey en mayúsculas
 *   size     lado del cuadro en px (default 72)
 *   rounded  radio del borde (default 14)
 *   accessibilityName  nombre neutro («Seña de la opción 2», «Seña a interpretar»)
 *            para cuando la glosa es la respuesta del ejercicio: reemplaza a la
 *            glosa en el lector de pantalla y en el texto del placeholder.
 *   variant  'card' para tarjetas de elección: sin chips propios (los gobierna la
 *            barra común) y las fotos fijas dejan pasar el toque a la tarjeta.
 *   onPress  solo con variant 'card': tocar el video (además de reproducirlo) elige la tarjeta.
 *   onLongPress  «mantener presionado» sobre un video. Por defecto muestra el
 *            nombre de la seña (useSignNameHint): el video toma el toque para
 *            reproducirse, así que el contenedor no lo recibiría. Las fotos no
 *            capturan toques: ahí lo resuelve el Pressable del contenedor.
 */
export default function SignImage({
  signKey,
  label,
  size = 72,
  rounded = 14,
  accessibilityName,
  variant = 'standalone',
  onPress,
  onLongPress,
  style,
  showPlaceholderIcon = true,
}) {
  const theme = useAppTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);

  const { showSignName } = useSignNameHint();
  const texto = accessibilityName ?? (label !== undefined ? label : String(signKey || '').toLocaleUpperCase('es'));
  const media = useSignMedia(signKey, texto);
  const assets = media.kind === 'still' ? media.sources : [];
  const caja = { width: size, height: size, borderRadius: rounded };
  const passThrough = variant === 'card';
  // En tarjeta, la imagen sin clip no es una parada extra: el nombre lo da la tarjeta.
  const noStop = { importantForAccessibility: 'no' };

  const [index, setIndex] = useState(0);
  const hasCarousel = assets.length > 1;
  const { translateX, panHandlers, step } = useVariationSwipe({
    index,
    count: assets.length,
    width: size,
    onIndexChange: setIndex,
  });

  // Si cambia la seña mostrada (ej: se reordena un ejercicio) se reinicia.
  useEffect(() => {
    setIndex(0);
    translateX.setValue(0);
  }, [signKey, translateX]);

  // Al arrastrar, la imagen se atenúa un poco hacia los bordes: ayuda a leer
  // que está por cambiar.
  const opacity = translateX.interpolate({
    inputRange: [-size, 0, size],
    outputRange: [0.4, 1, 0.4],
    extrapolate: 'clamp',
  });

  if (media.kind === 'clip') {
    // El nombre accesible es la glosa: `label` a veces es una abreviatura para el placeholder.
    return (
      <SignClip
        clip={media.clip}
        label={media.clip.gloss}
        neutralName={accessibilityName}
        size={size}
        rounded={rounded}
        variant={variant}
        onPress={onPress}
        onLongPress={onLongPress ?? (() => showSignName(signKey))}
        style={style}
      />
    );
  }

  if (assets.length > 0) {
    const nombre = accessibilityName ?? `Seña de ${texto}`;
    return (
      <View
        pointerEvents={passThrough && !hasCarousel ? 'none' : 'auto'}
        {...(passThrough && !hasCarousel ? noStop : null)}
        style={[caja, styles.marco, style]}
        {...(hasCarousel ? panHandlers : null)}
        accessible={!(passThrough && !hasCarousel)}
        accessibilityRole={hasCarousel ? 'adjustable' : 'image'}
        accessibilityLabel={nombre}
        accessibilityValue={hasCarousel ? { text: `Variación ${index + 1} de ${assets.length}` } : undefined}
        accessibilityHint={hasCarousel ? 'Desliza hacia los lados para ver otra variación' : undefined}
        accessibilityActions={hasCarousel ? VARIATION_ACTIONS : undefined}
        onAccessibilityAction={(event) => step(event.nativeEvent.actionName === 'increment' ? 1 : -1)}
      >
        <Animated.Image
          source={assets[index]}
          style={[styles.imagen, caja, hasCarousel && { opacity, transform: [{ translateX }] }]}
          resizeMode="contain"
        />
        {hasCarousel ? (
          <View pointerEvents="none" style={styles.dotsRow}>
            {assets.map((_, dotIndex) => (
              <View key={`dot-${dotIndex}`} style={[styles.dot, dotIndex === index && styles.dotActive]} />
            ))}
          </View>
        ) : null}
      </View>
    );
  }

  // ── Placeholder ──
  // El tamaño de la tipografía se escala con la caja para que sirva igual en la
  // grilla del diccionario (chica) que en el modal de detalle (grande).
  const tamañoTexto = Math.max(12, Math.round(size * 0.34));
  // Sin texto (nombre neutro) el icono es el único contenido: va más grande.
  const tamañoIcono = Math.max(12, Math.round(size * (accessibilityName ? 0.4 : 0.22)));

  return (
    <View
      pointerEvents={passThrough ? 'none' : 'auto'}
      {...(passThrough ? noStop : null)}
      style={[styles.placeholder, caja, style]}
      accessible={!passThrough}
      accessibilityLabel={accessibilityName ? `${accessibilityName}, imagen pendiente` : `Imagen de la seña ${texto} pendiente`}
    >
      {showPlaceholderIcon || accessibilityName ? (
        <Ionicons
          name="hand-left-outline"
          size={tamañoIcono}
          color={theme.colors.primary}
          style={styles.icono}
        />
      ) : null}
      {accessibilityName ? null : (
        <Text style={[styles.texto, { fontSize: tamañoTexto }]} numberOfLines={1}>
          {texto}
        </Text>
      )}
    </View>
  );
}

function createStyles(theme) {
  return StyleSheet.create({
    imagen: {
      position: 'absolute',
      top: 0,
      left: 0,
      backgroundColor: theme.colors.surfaceSunken,
    },
    // Recorta la imagen mientras se arrastra: no se sale de su casilla.
    marco: { overflow: 'hidden', backgroundColor: theme.colors.surfaceSunken },
    dotsRow: {
      position: 'absolute',
      bottom: 4,
      left: 0,
      right: 0,
      flexDirection: 'row',
      justifyContent: 'center',
      alignItems: 'center',
      gap: 4,
    },
    dot: {
      width: 5,
      height: 5,
      borderRadius: 3,
      backgroundColor: theme.colors.borderStrong,
    },
    // La activa es más ancha además de tener color: no se informa solo con color.
    dotActive: {
      width: 12,
      backgroundColor: theme.colors.primary,
    },
    placeholder: {
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: theme.colors.surfaceSunken,
      borderWidth: 1,
      borderColor: theme.colors.borderStrong,
      borderStyle: 'dashed',
      paddingHorizontal: 4,
      gap: 2,
    },
    icono: {
      opacity: 0.75,
    },
    texto: {
      fontFamily: poppins(900),
      color: theme.colors.primary,
      textAlign: 'center',
    },
  });
}
