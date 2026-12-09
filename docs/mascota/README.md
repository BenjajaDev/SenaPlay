# Gesti, la mascota de SeñaPlay

![Hoja de personaje de Gesti](gesti_hoja.png)

## Quién es

- **Nombre:** Gesti (de "gesto" y "gestilingo", el nombre de trabajo de la app).
- **Especie:** loro tricahue (*Cyanoliseus patagonus bloxami*).
- **Por qué un tricahue y por qué Talca:** es el emblema de la Reserva Nacional Altos de Lircay, en la región del Maule, y la app nace con el Club de Sordos de Talca. Es un ave chilena, social y de vuelo vistoso, que vive en bandada y comunica con todo el cuerpo.
- **Personalidad:** curioso, amable y paciente. Celebra cada avance sin presionar y nunca castiga un error. Es un amigo **oyente** que aprende junto a la persona usuaria, de la comunidad Sorda.

## Reglas de uso (no negociables)

1. **Nunca enseña señas con las alas.** Las alas terminan en tres "dedos de plumas" redondeados que solo sirven para saludar, apuntar o celebrar. No deben formar una configuración reconocible de LSCh. Las señas se enseñan **siempre con video real** de personas Sordas.
2. Sin sonido, onomatopeyas ni elementos de "habla" en la ilustración (los globos de texto son de la interfaz, nunca salen del pico).
3. No insinuar que es sordo ni que "no puede hablar". Es un oyente que aprende de la comunidad.
4. No mueve contenido de una seña: en pantallas de señas solo aparece fuera de la zona de la mano y sin animación propia que compita con el video.
5. Siempre con su bufanda violeta de marca.
6. Estado de validación: **pendiente de validar con el Club de Sordos de Talca** (diseño, tono y uso). Hasta entonces es una propuesta.

## Paleta

Colores de ilustración fijos (iguales en tema claro y oscuro). Viven en `src/shared/theme/tokens/colors.js` como `mascotColors`.

| Token | Hex | Uso |
|---|---|---|
| `olive` | `#6E7F2E` | cuerpo |
| `oliveLight` | `#8A9C42` | luz y volumen |
| `oliveDark` | `#55641F` | sombra |
| `yellow` | `#F2C230` | vientre |
| `red` | `#C8323C` | parche del vientre y mejillas |
| `blue` | `#2F6FB5` | plumas de las alas y cola |
| `blueLight` | `#5E97D4` | brillo de las alas |
| `beak` | `#E4DED0` | pico |
| `beakShade` | `#B9B0A0` | patas |
| `scarf` | `#8F1EAE` | bufanda (violeta primario del tema claro) |
| `scarfShade` | `#6E1789` | pliegue de la bufanda |
| `outline` | `#2A2A2A` | contorno de 3 px a escala 256 (6 px en el lienzo de 512) |
| `white` | `#FFFFFF` | anillo del ojo y halo exterior de 2 px |

## Poses

Lienzo de 512×512, personaje centrado y pies en una base común (y = 460), así al cambiar de pose no salta.

| Pose | Descripción |
|---|---|
| `saluda` | un ala levantada saludando, ojos contentos |
| `senala` | ala hacia la derecha de quien mira; para apuntar a la izquierda la app aplica `scaleX: -1` (`mirrored`) |
| `celebra` | ambas alas arriba, ojos brillantes y destellos simples |
| `piensa` | punta del ala junto al pico, ojos mirando hacia arriba |

Cada pose tiene su variante `_parpadeo` (idéntica salvo los ojos, que se cierran en arcos felices) para el parpadeo animado.

## Archivos

- `assets/mascota/src/gesti_<pose>[_parpadeo].svg`: fuente editable (8 archivos).
- `assets/mascota/gesti_<pose>[_parpadeo][@2x|@3x].png`: PNG transparentes a 160, 320 y 480 px; React Native elige la densidad.
- `docs/mascota/gesti_hoja.png`: hoja de personaje sobre blanco y sobre el fondo del tema oscuro.
- Componente: `src/shared/ui/mascot/Mascot.js` (`import { Mascot } from '../../../shared/ui'`).

## Cómo regenerar

Edita los SVG de `assets/mascota/src` y ejecuta:

```bash
node scripts/mascota/rasterizar.mjs
```

Usa Playwright con Chromium instalado de forma global (no es dependencia del proyecto). Si Node no lo encuentra: `NODE_PATH=$(npm root -g) node scripts/mascota/rasterizar.mjs`. El script reescribe todos los PNG y la hoja.

Si cambias un color, cámbialo también en `mascotColors`.
