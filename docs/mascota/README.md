# Gesti, la mascota de SeñaPlay

![Hoja de personaje de Gesti](gesti_hoja.png)

## Quién es

- **Nombre:** Gesti (de "gesto" y "gestilingo", el nombre de trabajo de la app).
- **Especie:** loro tricahue (*Cyanoliseus patagonus bloxami*).
- **Por qué un tricahue y por qué Talca:** es el emblema de la Reserva Nacional Altos de Lircay, en la región del Maule, y la app nace con el Club de Sordos de Talca. Es un ave chilena, social y de vuelo vistoso, que vive en bandada y comunica con todo el cuerpo.
- **Personalidad:** curioso, amable y paciente. Celebra cada avance sin presionar y nunca castiga un error. Es un amigo **oyente** que aprende junto a la persona usuaria, de la comunidad Sorda.

## Reglas de uso (no negociables)

1. **Nunca enseña señas con las alas.** Las alas terminan en cuatro plumas primarias redondeadas ("dedos de plumas") que solo sirven para saludar, apuntar o celebrar. No deben formar una configuración reconocible de LSCh. Las señas se enseñan **siempre con video real** de personas Sordas.
2. Sin sonido, onomatopeyas ni elementos de "habla" en la ilustración (los globos de texto son de la interfaz, nunca salen del pico).
3. No insinuar que es sordo ni que "no puede hablar". Es un oyente que aprende de la comunidad.
4. No mueve contenido de una seña: en pantallas de señas solo aparece fuera de la zona de la mano y sin animación propia que compita con el video.
5. Siempre con su bufanda violeta de marca.
6. Estado de validación: **pendiente de validar con el Club de Sordos de Talca** (diseño, tono y uso). Hasta entonces es una propuesta.

## Dirección de arte

- **Proporciones chibi:** cabeza grande y redonda (≈ 55 % de la altura) sobre un cuerpo en forma de pera, con una leve inclinación de cabeza por pose (3–7°) y un penacho de tres plumas.
- **Volumen y luz:** degradés radiales con luz arriba a la izquierda y sombra abajo a la derecha, brillo especular en la coronilla, luz de borde sutil, sombra de oclusión de la cabeza sobre el cuerpo y sombra de contacto en el suelo. Solo el halo usa filtro.
- **Contorno sin negro:** cada parte lleva un tono oscuro de su propio color (oliva oscuro en cuerpo y cabeza, azul oscuro en alas y cola, violeta oscuro en la bufanda, gris pardo en pico y patas). Se conserva el **halo blanco** exterior (estilo sticker) para que se lea en tema claro y oscuro.
- **Ojos y cejas:** grandes, con esclerótica sombreada por el párpado, iris con degradé (marrón oscuro a ámbar), pupila, dos brillos y un anillo claro sutil de tricahue. Las cejas cambian por pose.
- **Pico de loro:** mandíbula superior ganchuda color hueso (más oscuro, con contorno propio) que cae sobre la inferior. La sonrisa abierta de `saluda` y `celebra` se hace abriendo el pico, con la lengua rosada entre las mandíbulas.
- **Alas que señan:** ala en capas (cobertoras oliva en el hombro, plumas secundarias festoneando los lados y cuatro primarias largas, redondeadas y separadas en la punta que se leen como dedos): mano abierta (`saluda`, `celebra`), una pluma larga que apunta (`senala`) y puño junto a la barbilla (`piensa`). Patas con dos dedos hacia adelante y uñitas.
- **Arcos de movimiento dorados** (`#F2C230`, extremo redondo): son un rasgo de marca, "las señas se mueven". Los destellos de `celebra` y el "?" de `piensa` usan el mismo dorado.
- **Referencias:** se tomó el nivel de acabado y expresividad de mascotas modernas, no sus personajes.

## Paleta

Colores de ilustración fijos (iguales en tema claro y oscuro). Viven en `src/shared/theme/tokens/colors.js` como `mascotColors` y son la **fuente única**: `componer.mjs` los lee de ahí.

| Grupo | Tokens | Uso |
|---|---|---|
| Cuerpo | `olive` `#6E7F2E`, `oliveLight`, `oliveDark`, `oliveDeep` | cuerpo y cabeza (luz, base, sombra) y contorno |
| Vientre | `yellow` `#F2C230`, `yellowLight`, `yellowDark`; `red`, `redLight`, `redDark` | vientre y parche rojo (`yellow` también: arcos y destellos) |
| Alas y cola | `blue` `#2F6FB5`, `blueLight`, `blueDark` | plumas, dedos y contorno |
| Pico y patas | `beak`, `beakLight`, `beakShade`, `beakOutline`, `feetDark` | pico y patas grises |
| Boca | `mouth`, `tongue` | interior y lengua |
| Bufanda | `scarf` `#8F1EAE` (violeta primario del tema claro), `scarfLight`, `scarfShade`, `scarfDeep` | tela con pliegues |
| Ojos | `eyeRing`, `sclera`, `scleraShade`, `iris`, `irisLight`, `pupil`, `cheek` | ojos y mejillas |
| Sombras | `shadow`, `white` | sombra de contacto y halo |

## Poses

Lienzo de 512×512, personaje centrado y pies en una base común (y = 460), así al cambiar de pose no salta.

| Pose | Descripción |
|---|---|
| `saluda` | ala levantada con plumas abiertas, tres arcos de movimiento, cabeza inclinada y sonrisa abierta |
| `senala` | ala hacia la derecha con una pluma larga que apunta y mirada hacia allá; para apuntar a la izquierda la app aplica `scaleX: -1` (`mirrored`) |
| `celebra` | ambas alas arriba con plumas abiertas, sonrisa grande, arcos y destellos dorados |
| `piensa` | puño de plumas en la barbilla, una ceja levantada, mirada arriba y un "?" |

Cada pose tiene su variante `_parpadeo` (idéntica salvo los ojos, que se cierran en arcos felices) para el parpadeo animado.

## Archivos

- `scripts/mascota/componer.mjs`: arma los 8 SVG desde partes compartidas (defs, cuerpo, cabeza, ojos, cejas, pico, alas y efectos por pose).
- `assets/mascota/src/gesti_<pose>[_parpadeo].svg`: SVG **generados** (se versionan, no se editan a mano).
- `assets/mascota/gesti_<pose>[_parpadeo][@2x|@3x].png`: PNG transparentes a 160, 320 y 480 px; React Native elige la densidad.
- `docs/mascota/gesti_hoja.png`: hoja de personaje sobre blanco y sobre el fondo del tema oscuro.
- `docs/mascota/gesti_poster.png`: lámina de presentación (fondo azul marino, círculo amarillo y `saluda`).
- Componente: `src/shared/ui/mascot/Mascot.js` (`import { Mascot } from '../../../shared/ui'`).

## Cómo regenerar

Para cambiar la mascota edita `scripts/mascota/componer.mjs` (no los SVG) y ejecuta, en este orden:

```bash
node scripts/mascota/componer.mjs                                   # escribe los SVG
NODE_PATH=$(npm root -g) node scripts/mascota/rasterizar.mjs        # PNG 1x/2x/3x, hoja y póster
```

El rasterizador usa Playwright con Chromium instalado de forma global (no es dependencia del proyecto). El parpadeo queda alineado al píxel porque ambas variantes salen de la misma composición y solo cambia el grupo de ojos.

Si cambias un color, cámbialo en `mascotColors` y vuelve a correr los dos pasos. Meta de peso: cada PNG @3x ≤ 180 KB (el rasterizador recomprime sin pérdida con zlib 9).
