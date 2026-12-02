---
name: senaplay-bocetos-design
description: Propone bocetos de publicaciones de Instagram de SeñaPlay en Claude Design (artefacto de tipo Design), no como imágenes sueltas en el chat. Úsala cuando se pida bocetear, idear, explorar o proponer opciones o direcciones visuales para un post, carrusel, story o portada de SeñaPlay a partir de un tema o idea (ej. «dame ideas para un post sobre la racha», «bocetea la story del taller», «propón 3 opciones para anunciar los juegos»). Crea un lienzo con 3 bocetos lado a lado con direcciones distintas, recomienda uno, itera solo sobre el elegido y entrega el final con texto alternativo y copy. Aplica siempre las reglas de senaplay-instagram-diseno y pide los logos si no los encuentra.
---

# Bocetos de SeñaPlay en Claude Design

Convierte un tema en **3 bocetos comparables en un lienzo de Design**: un solo archivo, editable, con las tres direcciones lado a lado. Nunca entregues bocetos como imágenes sueltas en el chat.

Referencias: `references/direcciones.md` (las 3 direcciones con medidas por formato) · `plantillas/post/` (`canvas.json` y un artboard por dirección, en 4:5).

## 0. Requisitos

- **Reglas de marca:** carga la skill `senaplay-instagram-diseno` y léela entera, junto con su `references/formatos-y-zonas.md` y `references/marca-y-voz.md`. Mandan en paleta, logo, zona segura, accesibilidad, tono y contenido LSCh. Si no está disponible, dilo en una línea («No tengo la skill de diseño de Instagram de SeñaPlay; ¿qué reglas aplico?») y usa solo las que indique la persona.
- **Herramienta:** el tipo de artefacto **Design**. Sigue las instrucciones que trae al crearlo (archivos `project/canvas.json` y `project/*.dc.html`, assets subidos, sin verificar con capturas). Si no hay herramienta de artefactos o no aparece el tipo Design, dilo y detente: no lo reemplaces por imágenes en el chat.
- **Logos:** los SVG oficiales `senaplay_logotipo_oscuro.svg`, `senaplay_logotipo_claro.svg` y, para la dirección B, `senaplay_icono_claro.svg` (o `senaplay_icono_oscuro.svg` si B cambia de fondo). Búscalos en `docs/marca/logos/` del proyecto, en `logos/` de esta skill o de `senaplay-instagram-diseno`, o en los archivos adjuntos o del proyecto (carpeta `logos/`). Con terminal: `node <senaplay-instagram-diseno>/scripts/pieza.mjs logos`. **Si falta alguno, detente y pídelo**, con sus nombres exactos. Nunca los redibujes, no uses los PNG de la app ni un marcador en su lugar.
- **Look:** la marca SeñaPlay es el sistema de diseño de estas piezas. Si la persona tiene un Design System de SeñaPlay con tokens, úsalo e instálalo como dice el tipo Design; si no, aplica la marca directo. No uses otro sistema predeterminado ni la paleta propia del tipo Design. Poppins va por un `<link>` de Google Fonts en el `<helmet>`.

## 1. Brief: pide solo lo que falte

Necesitas cuatro datos:

| Dato | Valores |
|---|---|
| Tema | la idea de la publicación |
| Objetivo | informar · invitar a seguir · mostrar una función · difundir la LSCh |
| Formato | post 4:5 (por defecto) · cuadrado 1:1 · story 9:16 · carrusel |
| Texto clave | la frase principal (≤ 20 palabras en la imagen) |

Toma lo que ya dio la persona y **pregunta solo lo que falte, todo junto y una sola vez** (con AskUserQuestion si está disponible). Si no responde, decide: infiere el objetivo del tema, usa 4:5 y propone un texto clave marcado como «propuesta» en tu respuesta. No vuelvas a preguntar.

## 2. Contenido: sin inventar

- No inventes señas ni datos de la app (cifras, fechas, tiendas, precisión de la IA, funciones). Usa solo lo que dice `marca-y-voz.md` en «Qué se puede afirmar».
- Si la pieza necesita una seña o una cifra, deja un **marcador visible** en el boceto: un recuadro con borde punteado y texto `[SEÑA: <nombre> · por validar con la comunidad sorda de Talca]` o `[CIFRA: <qué dato>]`. El texto del marcador es real: ≥ 40 px y con contraste AA.
- Tono de práctica: nunca «aprender» ni sus formas.

## 3. Tres direcciones realmente distintas

Cada boceto cambia **fondo, esquina del logo y jerarquía**. Por defecto (medidas en `references/direcciones.md`):

| Boceto | Fondo | Protagonista | Logo |
|---|---|---|---|
| **A · Tipográfico** | degradado morado `#8F1EAE → #D032FC` | el texto clave en Poppins Black gigante | logotipo oscuro, superior derecha |
| **B · Manos** | degradado amarillo `#FFBC10 → #FFCF55` | el ícono oficial (manos) en grande; el texto lo acompaña | logotipo claro, inferior izquierda |
| **C · Minimalista** | oscuro `#140A1A` | una frase corta con mucho aire y un solo acento de color | logotipo oscuro, inferior derecha |

Si el tema pide otra cosa (por ejemplo, un dato como protagonista), cambia una dirección, pero mantén las tres distintas en fondo, esquina y jerarquía, y cada logo en la versión que contraste con su fondo. El mismo texto clave en los tres, para comparar la forma y no el mensaje.

## 4. Crear el lienzo

1. Crea **un** artefacto Design con `type_url` del tipo Design, `title` = «Bocetos · <tema>» y `auto_open: "after_first_write"`. Lee lo que devuelve y `artifact-type/reference/format.md` antes del primer artboard.
2. Sube los logos SVG como assets (`asset: true`) y usa la URL `/_blob/…` que devuelve, tal cual, en cada `<img>`. **Sube los logotipos sin fondo y con la caja ajustada al dibujo** (`senaplay_logotipo_oscuro_sin_fondo.svg` y `senaplay_logotipo_claro_sin_fondo.svg`, en `docs/marca/logos/`; si faltan, `node <senaplay-instagram-diseno>/scripts/pieza.mjs ajustar-logos <carpeta>` los genera): el SVG oficial trae un rectángulo de fondo, que se vería como una cajita sobre la pieza, y márgenes vacíos, con los que el logo mediría menos de lo que pide la regla. El ícono (`senaplay_icono_*.svg`) se sube tal cual. El tipo Design quita `<style>` de los SVG subidos. Si el logo oficial trae estilos en `<style>`, pásalos a atributos `fill`/`stroke` con los mismos valores, sin tocar formas ni colores, y dilo. Si trae imágenes incrustadas, no se puede subir: pide un SVG vectorial.
3. Escribe `project/canvas.json` desde `plantillas/post/canvas.json`:
   - Tres artboards en una fila: x = 0, ancho + 80 y 2 × (ancho + 80); y = 0.
   - Un título `title1` 300 px arriba.
   - Cada artboard con su `title` («A · Tipográfico — <tema>»…).
   - `Main.dc.html` es el boceto A.
4. Escribe y envía los artboards **uno por llamada**, en orden A, B, C. Parte de `plantillas/post/*.dc.html` y adapta medidas al formato con `references/direcciones.md`. Raíz fija al tamaño del formato, `$preview` igual.
5. **Carrusel:** cada dirección es una columna. Fila 1: portadas A, B y C. Fila 2, 120 px más abajo: la lámina 2 de cada una (`A-02.dc.html`…). Más láminas solo si las piden.

No verifiques con capturas ni vuelvas a leer lo que acabas de enviar (lo prohíbe el tipo Design). La conformidad se logra **por construcción**: coordenadas de la zona útil, colores de la tabla de contraste, tamaños ≥ 40 px y ≤ 20 palabras.

## 5. Proponer y recomendar

Tras crear o cambiar bocetos, responde con:

- El enlace al lienzo y, por boceto, **una línea** con lo que prioriza (ej. «A: impacto inmediato del mensaje en la grilla»).
- **Tu recomendación**: uno solo, con el motivo en una frase, según el objetivo.
- Los marcadores pendientes, si hay.

Enlaza cada boceto con `<url>#artboard-<ruta sin .dc.html>`.

## 6. Iterar solo el elegido

- Cambia **solo el artboard elegido** y solo lo pedido. No reescribas ni muevas los otros. No envíes `canvas.json` salvo que cambie la disposición.
- Antes de editar, lee de nuevo ese artboard: la persona pudo cambiarlo a mano en el lienzo. Edita sobre lo que hay.
- Cada cambio sigue las reglas de marca. Si piden algo que las rompe (otro color, logo al centro, más de 20 palabras), dilo en una línea y ofrece la alternativa que cumple.
- Responde con el enlace del artboard y una línea de lo que cambió.

## 7. Entregar el final

Cuando la persona apruebe uno:

1. Cambia el `title` de ese artboard a «Final · <tema>» (editando `canvas.json`). No borres los otros bocetos: si quiere quitarlos, que lo haga en el lienzo.
2. Revisa la checklist del §8 de `senaplay-instagram-diseno` sobre el código del artboard (sin capturas) y repórtala en la respuesta.
3. Entrega en la respuesta:
   - El enlace al artboard final.
   - **Texto alternativo**: transcribe todo el texto de la imagen y describe la composición y la posición del logo.
   - **Copy sugerido**: ≤ 150 palabras, con la invitación a seguir el proyecto y de 3 a 6 hashtags en CamelCase.
   - Los marcadores que falten completar. Si muestra una seña, la nota: «La seña debe validarla la comunidad sorda de Talca antes de publicar.»
4. Ofrece, en una línea, generar los archivos SVG + PNG verificados con `senaplay-instagram-diseno` (su plantilla y `pieza.mjs exportar`). También se puede exportar desde el lienzo con Compartir › Exportar.
