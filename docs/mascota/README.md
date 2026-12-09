# Gesti, la mascota de SeñaPlay

![Hoja de personaje de Gesti](gesti_hoja.png)

> **Versión vigente: Gesti ilustrado (versión B).** Arte raster pintado, generado con IA y descargado de Canva. El generador vectorial (`componer.mjs`) queda como **respaldo** (ver "Generador vectorial (respaldo)" al final). Las secciones "Dirección de arte", "Paleta" y "Poses" describen ese respaldo; las del ilustrado están abajo.

## Gesti ilustrado (versión B)

- **Aspecto:** **loro tricahue** (cuerpo **oliva**, alas y cola **azules** con puntas doradas, mancha del vientre y puntas de la cresta **rojas**, vientre amarillo) con la **marca en la bufanda y en el borde**: bufanda **violeta de marca** (degradé `#8F1EAE` → `#D333FF`) con el emblema de SeñaPlay en dorado, y un contorno tipo sticker violeta con filete blanco fino (se lee en tema claro y oscuro). El arte pintado original (lima, morado, magenta, bufanda amarilla) se recolorea en local, en el script, conservando el sombreado. Mismas reglas de uso que abajo (nunca enseña señas con las alas, sin habla, siempre con bufanda).
- **Poses:** `saluda`, `senala`, `celebra` (ojos cerrados, sin parpadeo) y `piensa`, con los mismos nombres de archivo que siempre (`assets/mascota/gesti_<pose>.png`, `@2x`, `@3x`), así que `Mascot.js` y quien lo usa no cambian.
- **Tamaños:** 160, 320 y 480 px (1x/2x/3x, lienzo cuadrado). Pies en y = 0,94 del lienzo y mismo alto de cuerpo en todas las poses, para que al cambiar de pose no salte.

### Flujo para actualizar el arte

1. **Descargar de Canva** las cuatro poses (PNG o JPG, fondo blanco, cualquier tamaño; lo ideal ≥ 1000 px) y nombrarlas `saluda`, `senala`, `celebra` y `piensa` en una carpeta. Los originales vigentes (1264 × 1264) están en el diseño de Canva «Gesti export temporal (SeñaPlay)», una página por pose en ese orden: se exporta como PNG y se renombra.
2. **Procesar** (Python 3; `pip install pillow numpy scipy`, no son dependencias del proyecto):

   ```bash
   python3 scripts/mascota/procesar_ilustrada.py <carpeta> --bufanda violeta --borde violeta-blanco --puntas dorado --hoja /tmp/hoja.png
   ```

   El script quita el fondo blanco por inundación desde los bordes (los blancos interiores, como ojos y brillos, se conservan; el borde queda con alfa suave y sin halo), normaliza el encuadre entre poses, escribe los PNG optimizados y `assets/mascota/gesti_meta.json`. Imprime el peso de cada archivo (meta: @3x ≤ 190 KB).
   Por defecto aplica el recoloreado y el borde de marca. Variantes (flags): `--bufanda violeta|dorada|original` (por defecto `violeta`), `--borde violeta|violeta-blanco|blanco|ninguno` (por defecto `violeta-blanco`), `--puntas dorado|azul` (puntas de las alas; por defecto `dorado`, un toque de marca) y `--sin-recolor` (deja el arte tal como viene). Ejemplo: `--bufanda dorada --borde violeta`.

   **Cómo recolorea.** Cada familia se detecta por tono (con transiciones suaves, sin bordes duros) y se re-mapea en Lab con una rampa monótona sobre la luminancia original: lima → oliva (`olive`/`oliveLight`/`oliveDark`), morado → azul (`blue`/`blueLight`/`blueDark`), magenta → rojo (`red`/`redLight`/`redDark`). El amarillo del vientre no se toca. La bufanda comparte tono con el vientre, así que se acota con un **polígono por pose** (ver abajo); sin polígono usa una detección automática más tosca. En la bufanda violeta, el trazo morado del emblema pasa a dorado para leerse. El **borde** se dibuja tras el encuadre (por densidad), solo alrededor del cuerpo (no de destellos ni arcos) y reduce algo el tamaño del cuerpo (~7 %) para que quepa en el lienzo.
3. **Revisar `gesti_meta.json`** con la hoja de prueba (`--hoja`: filas sobre fondo claro, oscuro, ojos detectados en rojo y párpados cerrados). Por pose guarda `ojos: [{cx, cy, rx, ry}]` en 0..1 del lienzo, y `parpado` / `parpadoBorde` (color muestreado de la cabeza sobre los ojos). Si un ojo se detecta mal o el color del párpado desentona, corrígelo a mano en el JSON, o fija los ojos de esa pose en `assets/mascota/src/config.json`, sección `ojos` (coordenadas 0..1 de la imagen original; lista vacía = sin parpadeo), y vuelve a correr el script. La sección `bufanda` de ese mismo archivo trae el **polígono de la bufanda por pose** (coordenadas 0..1 de la imagen original, con el nudo y la colita; ajustado contra el vientre y holgado donde hay fondo o alas): si cambias el arte, revisa que el polígono siga encerrando la bufanda (las láminas de más resolución mantienen la composición, así que los mismos valores sirven). El formato antiguo de `ojos.json` (poses en la raíz) se sigue leyendo con `--ojos`.
4. **Probar en la app:** `npx jest src/shared/ui` y mirar a Gesti en el tutorial (parpadeo alineado con los ojos, párpado del mismo color que la cabeza).

`python3 -m pytest scripts/mascota` y `python3 scripts/mascota/procesar_ilustrada.py --autoprueba` prueban la tubería con una imagen sintética.

### Animación (`src/shared/ui/mascot/`)

Todo con `Animated` y driver nativo, sin librerías, y desde los pies (`transformOrigin`). Con "reducir movimiento" o `animated={false}` queda la imagen quieta, sin párpados.

- **Siempre (idle):** respiración (`scaleY` 1 → 1,015 con `scaleX` inverso leve) y flotación de pocos px.
- **Por pose** (`mascotMotion.js`): `saluda` balanceo de ±3° en ráfagas; `celebra` saltito cada ~2 s con squash and stretch al aterrizar; `piensa` inclinación lenta de ±2°; `senala` empuje corto hacia donde apunta (el espejo de `mirrored` lo invierte).
- **Parpadeo:** dos `Animated.View` (elipses del color de párpado, con borde inferior más oscuro) sobre los ojos del meta, que bajan con `scaleY` en ~140 ms cada 3 a 6 s, a veces doble. Una pose sin ojos en el meta, o sin meta, **no parpadea** (ya no existen las variantes `_parpadeo.png`).
- **Pop** al cambiar de pose.
- En pantallas de juego con señas (tarjetas del tutorial, `CoachMark`) Gesti va con `animated={false}`; solo anima en el onboarding.

## Historia de Gesti

Gesti es un loro tricahue de la precordillera del Maule, cerca de Talca. Los tricahue son conversadores y andan siempre en bandada. Un día Gesti descubrió que en su ciudad mucha gente conversa con las manos, y quiso sumarse a la conversación.

Lo que sabe lo conoce gracias a la comunidad Sorda de Talca, y por eso la respeta y la nombra: ella es quien enseña la Lengua de Señas Chilena. Gesti **también está practicando**. Va conociendo SeñaPlay al mismo tiempo que tú, se equivoca, lo vuelve a intentar y celebra contigo cada avance. No es profesor ni maestro: es tu **compañero de práctica**.

- **Cómo es:** curioso, entusiasta y paciente. Nunca se burla de un error.
- **Cómo habla:** "practiquemos", "¿lo intentamos de nuevo?", "¡lo logramos!". Cuando practican juntos usa la primera persona plural, y a veces confiesa que él también duda ("yo también me confundo, ¡mira la pista!").
- **Qué no hace:** no enseña señas (las señas se ven siempre en video real de personas Sordas), no corrige con dureza y no finge ser sordo: es un amigo oyente.

## Quién es

- **Nombre:** Gesti (de "gesto" y "gestilingo", el nombre de trabajo de la app).
- **Especie:** loro tricahue (*Cyanoliseus patagonus bloxami*).
- **Por qué un tricahue y por qué Talca:** es el emblema de la Reserva Nacional Altos de Lircay, en la región del Maule, y la app nace con el Club de Sordos de Talca. Es un ave chilena, social y de vuelo vistoso, que vive en bandada y comunica con todo el cuerpo.
- **Personalidad:** curioso, amable y paciente. Celebra cada avance sin presionar y nunca castiga un error. Es un amigo **oyente** que también está practicando y avanza junto a la persona usuaria, con lo que conoce de la comunidad Sorda.

## Reglas de uso (no negociables)

1. **Nunca enseña señas con las alas.** Las alas terminan en cuatro plumas primarias redondeadas ("dedos de plumas") que solo sirven para saludar, apuntar o celebrar. No deben formar una configuración reconocible de LSCh. Las señas se muestran **siempre con video real** de personas Sordas.
2. Sin sonido, onomatopeyas ni elementos de "habla" en la ilustración (los globos de texto son de la interfaz, nunca salen del pico).
3. No insinuar que es sordo ni que "no puede hablar". Es un oyente que practica junto a la persona usuaria y respeta a la comunidad Sorda.
4. No mueve contenido de una seña: en pantallas de señas solo aparece fuera de la zona de la mano y sin animación propia que compita con el video.
5. Siempre con su bufanda violeta de marca.
6. Estado de validación: **pendiente de validar con el Club de Sordos de Talca** (diseño, tono y uso). Hasta entonces es una propuesta.

## Generador vectorial (respaldo)

Lo que sigue documenta el Gesti vectorial anterior, que se conserva por si hay que volver a él. Sus PNG ya no están en `assets/mascota/`; `rasterizar.mjs` los regenera (incluidas las variantes `_parpadeo`, que `Mascot.js` ya no usa: habría que reponer ese código para volver al arte vectorial).

### Dirección de arte

- **Proporciones chibi:** cabeza grande y redonda (≈ 55 % de la altura) sobre un cuerpo en forma de pera, con una leve inclinación de cabeza por pose (3–7°) y un penacho de tres plumas.
- **Volumen y luz:** degradés radiales con luz arriba a la izquierda y sombra abajo a la derecha, brillo especular en la coronilla, luz de borde sutil, sombra de oclusión de la cabeza sobre el cuerpo y sombra de contacto en el suelo. Solo el halo usa filtro.
- **Contorno sin negro:** cada parte lleva un tono oscuro de su propio color (oliva oscuro en cuerpo y cabeza, azul oscuro en alas y cola, violeta oscuro en la bufanda, gris pardo en pico y patas). Se conserva el **halo blanco** exterior (estilo sticker) para que se lea en tema claro y oscuro.
- **Ojos y cejas:** grandes, con esclerótica sombreada por el párpado, iris con degradé (marrón oscuro a ámbar), pupila, dos brillos y un anillo claro sutil de tricahue. Las cejas cambian por pose.
- **Pico de loro:** mandíbula superior ganchuda color hueso (más oscuro, con contorno propio) que cae sobre la inferior. La sonrisa abierta de `saluda` y `celebra` se hace abriendo el pico, con la lengua rosada entre las mandíbulas.
- **Alas que señan:** ala en capas (cobertoras oliva en el hombro, plumas secundarias festoneando los lados y cuatro primarias largas, redondeadas y separadas en la punta que se leen como dedos): mano abierta (`saluda`, `celebra`), una pluma larga que apunta (`senala`) y puño junto a la barbilla (`piensa`). Patas con dos dedos hacia adelante y uñitas.
- **Arcos de movimiento dorados** (`#F2C230`, extremo redondo): son un rasgo de marca, "las señas se mueven". Los destellos de `celebra` y el "?" de `piensa` usan el mismo dorado.
- **Referencias:** se tomó el nivel de acabado y expresividad de mascotas modernas, no sus personajes.

### Paleta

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

### Poses

Lienzo de 512×512, personaje centrado y pies en una base común (y = 460), así al cambiar de pose no salta.

| Pose | Descripción |
|---|---|
| `saluda` | ala levantada con plumas abiertas, tres arcos de movimiento, cabeza inclinada y sonrisa abierta |
| `senala` | ala hacia la derecha con una pluma larga que apunta y mirada hacia allá; para apuntar a la izquierda la app aplica `scaleX: -1` (`mirrored`) |
| `celebra` | ambas alas arriba con plumas abiertas, sonrisa grande, arcos y destellos dorados |
| `piensa` | puño de plumas en la barbilla, una ceja levantada, mirada arriba y un "?" |

Cada pose tiene su variante `_parpadeo` (idéntica salvo los ojos, que se cierran en arcos felices) para el parpadeo animado.

### Archivos

- `scripts/mascota/componer.mjs`: arma los 8 SVG desde partes compartidas (defs, cuerpo, cabeza, ojos, cejas, pico, alas y efectos por pose).
- `assets/mascota/src/gesti_<pose>[_parpadeo].svg`: SVG **generados** (se versionan, no se editan a mano).
- `assets/mascota/gesti_<pose>[@2x|@3x].png`: PNG transparentes a 160, 320 y 480 px; React Native elige la densidad (hoy los del ilustrado).
- `assets/mascota/gesti_meta.json`: ojos y color de párpado por pose (lo escribe `procesar_ilustrada.py`).
- `assets/mascota/src/config.json`: ojos manuales opcionales y polígono de la bufanda por pose, para el script.
- `docs/mascota/gesti_hoja.png`: hoja de personaje sobre blanco y sobre el fondo del tema oscuro.
- `docs/mascota/gesti_poster.png`: lámina de presentación (fondo azul marino, círculo amarillo y `saluda`).
- Componente: `src/shared/ui/mascot/Mascot.js` (`import { Mascot } from '../../../shared/ui'`).

### Cómo regenerar

Para cambiar la mascota edita `scripts/mascota/componer.mjs` (no los SVG) y ejecuta, en este orden:

```bash
node scripts/mascota/componer.mjs                                   # escribe los SVG
NODE_PATH=$(npm root -g) node scripts/mascota/rasterizar.mjs        # PNG 1x/2x/3x, hoja y póster
```

El rasterizador usa Playwright con Chromium instalado de forma global (no es dependencia del proyecto). El parpadeo queda alineado al píxel porque ambas variantes salen de la misma composición y solo cambia el grupo de ojos.

Si cambias un color, cámbialo en `mascotColors` y vuelve a correr los dos pasos. Meta de peso: cada PNG @3x ≤ 180 KB (el rasterizador recomprime sin pérdida con zlib 9).
