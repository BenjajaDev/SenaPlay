---
name: senaplay-instagram-diseno
description: Reglas de diseño para TODA pieza gráfica de redes sociales de SeñaPlay (Instagram y similares) — publicación, post, carrusel, story, historia, reel, portada de reel, destacada, banner, anuncio, flyer digital, video, intro o cierre animado del logo, o cualquier imagen para redes. Úsala SIEMPRE que se pida diseñar, redactar, revisar o exportar una pieza para redes de SeñaPlay, aunque no se diga «Instagram» ni «diseño» (ej. «haz un post sobre la racha», «arma un carrusel de los juegos», «una story para anunciar el taller», «la portada del reel», «un copy para la publicación de mañana»). Define paleta, tipografía, logo en esquina, formatos y zonas seguras, accesibilidad, voz de marca (práctica, nunca «aprender»), reglas de contenido LSCh, entrega (SVG + PNG + alt + copy) y la checklist obligatoria. Si no encuentra los logos oficiales u otra imagen necesaria, se detiene y los pide.
---

# Piezas de redes de SeñaPlay

SeñaPlay es un espacio de **práctica** de la Lengua de Señas Chilena (LSCh): niveles cortos, juegos y cámara con IA para ejercitarla todos los días y fomentar su uso, a tu ritmo. Se construye junto a la comunidad sorda de Talca.

Esta skill manda en las piezas de redes. Su paleta es un subconjunto de la identidad de la app (`src/shared/theme/tokens/`, `docs/07-design-system.md`); `senaplay-ui` sigue mandando dentro de la app y del portal. Las skills externas de diseño (`frontend-design`, `ui-ux-pro-max`…) sirven para composición y jerarquía, nunca para cambiar colores, fuentes ni estas reglas.

Referencias: `references/marca-y-voz.md` (tono, vocabulario, qué se puede afirmar, copy y alt) · `references/formatos-y-zonas.md` (medidas exactas, coordenadas del logo, escala tipográfica) · `plantillas/` (un SVG + ficha por formato) · `fuentes/` (Poppins, licencia OFL).

La skill se instala en el repo de SeñaPlay, en `~/.claude/skills/` y en claude.ai. En esta guía, `<skill>` es la carpeta donde está este archivo.

## 0. Logos e imágenes: búscalos y, si faltan, pídelos

**Antes de diseñar**, ubica los logos oficiales. Si hay terminal, ejecuta `node <skill>/scripts/pieza.mjs logos`. Si no, búscalos tú en este orden:

1. La carpeta que indique la persona (`--logos <dir>` o `$SENAPLAY_LOGOS`).
2. `docs/marca/logos/` del proyecto abierto.
3. `<skill>/logos/`.
4. Archivos adjuntos en la conversación o en el conocimiento del proyecto de claude.ai (carpeta `logos/`).

Se necesitan como mínimo `senaplay_logotipo_oscuro.svg` y `senaplay_logotipo_claro.svg`.

**Si falta alguno, detente y pídelo, siempre**, nombrando los archivos exactos y que deben ser los SVG oficiales. No diseñes «mientras tanto». No los redibujes ni los recrees con texto o formas. No uses los PNG de la app, capturas, logos de internet ni un marcador provisorio. El verificador hace lo mismo: sale con código 3 y el mensaje de qué pedir.

Lo mismo con cualquier otra imagen que la pieza necesite (fotos, clips o capturas de la app): si no está, pídela. Nunca la reemplaces por una imagen generada con IA, de stock o aproximada; menos aún si muestra personas o manos.

Cuando la persona entregue los logos, guárdalos en `docs/marca/logos/` del proyecto y ofrece copiarlos a `<skill>/logos/`, para que la skill los tenga en cualquier instalación.

## 1. Antes de diseñar

Define, sin preguntar lo que ya esté claro: **formato** (por defecto post 4:5), **el único mensaje** de la pieza (una frase), si **muestra una seña**, y en un carrusel cuántas láminas (5–7, una idea por lámina). Si el pedido trae dos mensajes, propón dos piezas o un carrusel.

## 2. Voz

- Nunca «aprender» ni sus formas (aprende, aprendizaje…). Di practicar, ejercitar, jugar, usar.
- Cercano, inclusivo y lúdico. Personas sordas como protagonistas: «junto a la comunidad sorda de Talca», nunca «ayudar a los sordos». «Lengua de señas», no «lenguaje».
- Las piezas que presentan el proyecto llevan en el copy el **aviso de alcance**: SeñaPlay no reemplaza a instituciones ni a intérpretes (texto exacto en `references/marca-y-voz.md`).
- Solo funciones que la app ya tiene; la tabla de qué se puede afirmar está en `references/marca-y-voz.md`. Ante la duda, pregunta antes de prometer.

## 3. Paleta (única)

| Rol | Color |
|---|---|
| Degradado morado | `#8F1EAE → #D032FC` |
| Degradado amarillo | `#FFBC10 → #FFCF55` |
| Fondo oscuro | `#140A1A` |
| Blanco | `#FFFFFF` |
| Neutros **solo para texto** | `#F4F0FF`, `#D2C9E4` (sobre oscuro) · `#2B1733` (sobre claro) |

- Degradados en diagonal (arriba-izquierda → abajo-derecha), siempre entre los dos extremos de un mismo par. No mezcles morado con amarillo en un degradado ni uses tonos intermedios sueltos.
- Sin sombras de color, sin otros tonos, sin transparencias que fabriquen colores nuevos.
- El magenta de redes es `#D032FC` (el del logo); en la app el token equivalente es `primaryAlt #D333FF`. No los mezcles.

**Texto sobre cada fondo** (contraste WCAG medido; «grande» = ≥ 52 px en negrita o ≥ 67 px en regular):

| Fondo | Cualquier tamaño | Solo texto grande | Nunca |
|---|---|---|---|
| `#140A1A` | `#FFFFFF`, `#FFCF55`, `#FFBC10`, `#F4F0FF`, `#D2C9E4`, `#D032FC` | — | `#8F1EAE` (2,7:1) |
| `#FFFFFF` | `#140A1A`, `#2B1733`, `#8F1EAE` | `#D032FC` | amarillos |
| Degradado morado | — (texto chico: sobre un panel `#140A1A`) | `#FFFFFF`, `#F4F0FF` | `#140A1A`, amarillos |
| Degradado amarillo | `#140A1A`, `#2B1733` | `#8F1EAE` | blanco |

## 4. Tipografía

Poppins siempre (la fuente de la app). Títulos en **Black 900 o ExtraBold 800**, cuerpo en Medium 500, antetítulos en Bold 700 en mayúsculas. Mínimo **40 px** en lienzo de 1080 de ancho, máximo **~20 palabras** en la imagen, un solo mensaje. Escala completa en `references/formatos-y-zonas.md`.

## 5. Logo

- Solo los SVG oficiales ubicados en el §0 (ícono y logotipo, claro y oscuro); si faltan, se piden. **Nunca** lo redibujes, recolorees, recortes, rotes, deformes ni le agregues sombra, contorno o fondo.
- **Caja y fondo del logotipo.** El SVG oficial es un cuadrado de 1024 con márgenes vacíos y un rectángulo de fondo. Las medidas de abajo (esquina, 12–16 %, proporción) se aplican al **dibujo**, que ocupa la caja `viewBox="153.75 219 716 610"` (proporción 0,852), y el logo va **sin fondo**, porque el fondo lo pone la pieza. `pieza.mjs` ajusta la caja y quita el fondo solo al incrustar el logo. Para usarlo en otra herramienta (Claude Design, Canva…), los derivados ya están en `docs/marca/logos/senaplay_logotipo_{oscuro,claro}_sin_fondo.svg` y `.png`; si faltan, `node <skill>/scripts/pieza.mjs ajustar-logos <carpeta>` los genera. Solo cambia el `viewBox` y se quita el rectángulo: las formas no se tocan.
- En la esquina va el **logotipo** (manos + «SeñaPlay»), siempre, en **una** esquina de la zona útil (margen 6 % del ancho medido desde la zona segura), con ancho entre **12 % y 16 %** del lienzo (por defecto 14 % = 151,2 px) y su proporción original.
- **Versión según el fondo de esa esquina:**

| Fondo bajo el logo | Archivo |
|---|---|
| Oscuro `#140A1A` o morado | `senaplay_logotipo_oscuro.svg` (texto amarillo) |
| Blanco o amarillo | `senaplay_logotipo_claro.svg` (texto morado) |

- Si el fondo cambia entre láminas, cambia la versión y, si hace falta, la esquina. Nunca se omite.
- Nunca sobre texto ni rostros (marca rostros con `data-zona="rostro"`). Sobre degradado morado las manos moradas pierden fuerza: si la composición lo permite, deja la esquina del logo sobre una zona `#140A1A`.
- Un solo logotipo por pieza. El **ícono oficial** (`senaplay_icono_*.svg`, las manos sobre su tile) puede ir además como protagonista gráfico. Úsalo tal cual, sin recortar las manos fuera del tile, sin tapar texto y en la versión que contraste: `senaplay_icono_claro.svg` (tile morado) sobre amarillo o blanco, `senaplay_icono_oscuro.svg` (tile amarillo) sobre oscuro o morado. Nunca dibujes manos propias.

## 6. Contenido en LSCh

- **No inventes señas.** No dibujes manos en posiciones que se lean como una seña, no describas cómo se hace una seña y no uses la fuente `LenguaDeSenasChilenaHef` ni fotos de manos salvo material validado.
- Fuente preferida: los clips del Club de Sordos de Talca (`docs/11-contenido-club-talca.md`), con crédito.
- Si la pieza muestra una seña o una letra del alfabeto manual: `data-muestra-sena="si"` y en `## Notas` de la ficha: **«La seña debe validarla la comunidad sorda de Talca antes de publicar.»** El verificador lo exige.
- Personas en foto o video: con consentimiento escrito, rostro y manos visibles, sin elementos encima. En reels, todo con subtítulos: nada se comunica solo con audio.

## 7. Flujo de trabajo

1. Ubica los logos y las imágenes (§0). Si falta algo, pídelo y espera.
2. Copia la plantilla del formato desde `<skill>/plantillas/` a la carpeta de la pieza. Dentro del repo de SeñaPlay es `docs/marca/instagram/AAAA-MM-DD-tema/`; fuera, una carpeta de trabajo. En un carrusel: `01-portada.svg`, `02-….svg`…
3. Edita el SVG respetando las convenciones (abajo). Diseña con las medidas de `references/formatos-y-zonas.md`.
4. Escribe la ficha `.md` con el mismo nombre: `## Texto alternativo`, `## Copy`, `## Notas`. En un carrusel, cada lámina lleva su alt y solo la `01-` lleva el copy.
5. Verifica y exporta. Necesita Node y Playwright; las fuentes vienen en la skill.

```bash
node <skill>/scripts/pieza.mjs exportar <carpeta-de-la-pieza>/*.svg
```

   Códigos de salida: 0 bien · 1 la pieza tiene errores (corrígelos) · 3 faltan logos o imágenes (pídelos, §0). Si no hay terminal o falta Playwright (por ejemplo, en claude.ai sin ejecución de código), aplica la checklist del §8 a mano y di en la entrega que no se pudo verificar automáticamente.
6. Mira cada PNG (Read) y pasa la checklist manual (§8).
7. Entrega: el SVG autocontenido y el PNG de `salida/` (con SendUserFile en la nube), y en la respuesta el alt y el copy listos para pegar. `salida/` no se commitea.

**Convenciones del SVG** (las plantillas ya las cumplen):

- Raíz: `width`, `height` y `viewBox="0 0 W H"` exactos, `data-formato="post|cuadrado|story"`, `data-muestra-sena="si|no"`.
- Logo: `<image id="logo" href="senaplay_logotipo_<versión>.svg" x y width height>`; el verificador lo busca por nombre en las carpetas del §0.
- Texto como `<text>` real (no trazado), `font-family: Poppins`, con `fill` explícito; colores solo de la paleta.
- Degradados con `<linearGradient>` y `stop-color` de la paleta.
- Rostros en fotos: un `<rect data-zona="rostro" fill="none">` encima del rostro.

## 8. Checklist antes de entregar

El verificador revisa lo automático y sale con error si algo falla; no entregues con un ✕.

| Punto | Automático (`pieza.mjs`) | Revisa tú en el PNG |
|---|---|---|
| Formato | lienzo y `viewBox` exactos para post, cuadrado o story | que sea el formato pedido |
| Logo en esquina | uno solo, logotipo SVG, en una esquina de la zona útil, 12–16 % del ancho, proporción original, sin tapar texto ni rostros | que se lea completo y respire |
| Versión correcta | oscuro sobre oscuro o morado, claro sobre blanco o amarillo | — |
| Paleta | todos los rellenos, trazos y degradados; neutros solo en texto | que no haya fotos o imágenes con colores que rompan la paleta |
| Zona segura | todo texto dentro de la zona útil | lo decorativo no compite con el mensaje |
| Contraste | peor píxel de fondo bajo cada texto: 4,5:1, o 3:1 si es grande | nada se comunica solo con color |
| Tamaño de texto | ≥ 40 px, Poppins cargada | jerarquía clara: un protagonista |
| Palabras | ≤ 20 en la imagen | un solo mensaje |
| Vocabulario | sin «aprender» ni términos ofensivos; avisos de promesas | que no prometa funciones que la app no tiene |
| Ficha | alt, copy ≤ 150 palabras con invitación a seguir, nota de validación si hay seña | alt fiel al texto de la imagen; ninguna seña inventada |

Si un punto no puede cumplirse (por ejemplo, faltan los SVG del logo o una foto), detente y pide lo que falta: no lo reemplaces por una aproximación.

## 9. Video: logo animado para intro y cierre

El logo se anima con `scripts/logoAnimado.mjs`, a partir de los SVG oficiales. Es la única forma de moverlo: nunca lo animes a mano ni lo rehagas en otra herramienta (§5).

```bash
node <skill>/scripts/logoAnimado.mjs --salida <carpeta-de-la-pieza>/salida
```

Necesita Node, Playwright y ffmpeg. Por defecto genera los dos formatos (`story` 9:16 y `post` 4:5) y los dos perfiles; con `--variante claro` usa el logotipo claro, sobre fondo blanco; con `--formato cuadrado` el 1:1.

| Perfil | Duración | Úsalo para |
|---|---|---|
| `corto` | 4,2 s | abrir una publicación o un reel |
| `completo` | 7 s | cerrar una publicación; el logo queda quieto más tiempo |

Guion: la mano con el play aparece sola, de pie, y saluda; gira hasta quedar horizontal; la otra mano asoma desde detrás, ya horizontal; las dos se presionan una contra otra (la seña); salen los arcos, aparece «SeñaPlay» y el logo queda quieto. Se escribe en `scripts/animacionLogo.mjs`, que tiene pruebas.

**Sin fondo, para poner sobre otra publicación:** agrega `--transparente`. Genera, por cada formato y perfil, `…_sin_fondo.webm` (VP9 con alfa, de ~1 MB) y `…_sin_fondo.mov` (ProRes 4444, de 30 a 60 MB, el más compatible con editores de video), más el fotograma final en PNG transparente. Instagram no importa transparencia: la superposición se hace en un editor de video que la admita. Elige la variante por el fondo de la pieza sobre la que va (`oscuro` sobre oscuro o morado; `claro` sobre blanco o amarillo) y mira que el logo contraste con lo que tiene detrás: el video solo lleva el logo, así que no puede ir sobre fotos ni sobre texto (§5).

Reglas:

- **El último fotograma es el logo oficial.** El generador lo compara con el SVG y falla si más de 0,01 % de los píxeles difiere (solo el borde entre las dos manos). Se entrega también el PNG de ese fotograma, para portada.
- **La mano de abajo nunca se ve separada de la de arriba.** El SVG oficial la trae parcialmente tapada: asoma siempre desde detrás de la otra y el movimiento solo las acerca, así no hay que inventar la parte oculta. Si se pide un movimiento que las separe, o las dos manos de pie por separado, hace falta el dibujo completo de cada mano: pídelo, no lo dibujes.
- **Es una seña.** El gesto alude a la seña «seña»: la ficha lleva `data-muestra-sena="si"` y la nota de validación de la comunidad sorda de Talca (§6).
- **Todo dentro de la zona segura** del formato y **sin audio**: nada se comunica solo con sonido. El único texto es el del logo.
- **Un video grabado como referencia del gesto** (de una persona del equipo) sirve solo para el ritmo y el movimiento. No se publica, no se comparte y no se calca.
- Para unir la intro o el cierre con otro video, la resolución y los 30 fps coinciden con los de la publicación; el fondo `#140A1A` es el mismo del logo oscuro.

