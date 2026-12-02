# Las tres direcciones, con medidas

Todo en píxeles del artboard. La zona útil, el margen y el tamaño del logo vienen de `senaplay-instagram-diseno/references/formatos-y-zonas.md`. Si esa tabla cambia, manda ella.

Logo: ancho `w = 151,2` (14 %), alto `h = 128,8` (proporción 0,852 de la caja ajustada al dibujo; el SVG se sube con `pieza.mjs ajustar-logos`).

## A · Tipográfico (degradado morado)

- Fondo: `background: linear-gradient(135deg, #8F1EAE 0%, #D032FC 100%)`.
- Logo: `senaplay_logotipo_oscuro.svg`, esquina **superior derecha**.
- Jerarquía:
  1. Texto clave en Poppins 900, gigante, blanco, máximo 3 líneas.
  2. Antetítulo o bajada en blanco, **≥ 52 px en 700**: sobre el degradado solo cabe texto grande.
  3. Píldora de invitación con degradado amarillo y texto `#140A1A`.
- Texto chico (< 52 px): solo sobre un panel `#140A1A` (radio 24, relleno 48).

## B · Manos (degradado amarillo)

- Fondo: `background: linear-gradient(135deg, #FFBC10 0%, #FFCF55 100%)`.
- Protagonista: `senaplay_icono_claro.svg` (manos sobre tile morado), grande y centrado, sin recortar ni alterar, `alt=""` porque es decorativo.
- Logo: `senaplay_logotipo_claro.svg`, esquina **inferior izquierda**.
- Jerarquía:
  1. El ícono.
  2. Texto clave en Poppins 800 `#140A1A`.
  3. Bajada en Poppins 500 `#2B1733`.
- `#8F1EAE` como texto, solo si es grande. Nada de blanco ni amarillo como texto.
- El bloque de texto termina al menos 48 px antes del borde superior del logo.

## C · Minimalista (oscuro)

- Fondo: `#140A1A` plano.
- Logo: `senaplay_logotipo_oscuro.svg`, esquina **inferior derecha**.
- Jerarquía:
  1. Una frase corta en Poppins 800 blanco, con ancho de línea acotado.
  2. Un único acento: barra de 96×12 px con el degradado morado, o una palabra en `#FFBC10`.
  3. Bajada opcional en Poppins 500 `#D2C9E4`.
- Mucho aire: el texto ocupa menos de un tercio del lienzo.

## D · Tipográfico minimalista (la mezcla de A y C)

Es la dirección preferida cuando se pide combinar la fuerza tipográfica de A con el aire de C.

- Fondo: `#140A1A` plano.
- Gráfico: un círculo con el degradado morado, de radio 300 y centrado en la esquina superior derecha (se sale del lienzo), siempre igual en toda la serie. Texto y logo nunca lo tocan.
- Logo: `senaplay_logotipo_oscuro`, esquina **inferior derecha**, la misma en todas las láminas.
- Jerarquía:
  1. Texto clave en Poppins 900 de 88–120 px, blanco, con la palabra o frase que importa en `#FFBC10`.
  2. Barra de acento de 96×12 px con el degradado morado sobre el texto (o, en una lámina con antetítulo, bajo él).
  3. Bajada opcional en Poppins 500 de 44 px, `#D2C9E4`.
  4. Si hay invitación, un botón «Síguenos» (píldora amarilla) o «Desliza →» en `#FFCF55`.
- Un mensaje por lámina, de 8 palabras o menos; la serie de 5 láminas es: portada, el espacio, qué hay en la app, la comunidad, cierre.
- El bloque de texto arranca alrededor de y = 400–560 y deja libre la mitad de abajo: el aire es parte del diseño.

## Coordenadas por formato

| | post 4:5 (1080×1350) | cuadrado 1:1 (1080×1080) | story 9:16 (1080×1920) |
|---|---|---|---|
| Zona útil | x 98,55–981,45 · y 64,8–1285,2 | x 199,8–880,2 · y 64,8–1015,2 | x 64,8–1015,2 · y 333,6–1586,4 |
| Ancho útil | 882,9 | 680,4 | 950,4 |
| Logo sup. der. (A) | 830,25 · 64,8 | 729 · 64,8 | 864 · 333,6 |
| Logo inf. izq. (B) | 98,55 · 1156,4 | 199,8 · 886,4 | 64,8 · 1457,6 |
| Logo inf. der. (C) | 830,25 · 1156,4 | 729 · 886,4 | 864 · 1457,6 |
| A: texto clave | 104–120 px | 88–96 px | 128–140 px |
| B: ícono | 520×520, x 280, y 96 | 400×400, x 340, y 96 | 640×640, x 220, y 420 |
| B: texto clave | 80 px | 64–72 px | 96 px |
| C: frase | 80 px, ancho ≤ 720 | 72 px, ancho ≤ 600 | 96 px, ancho ≤ 860 |
| Bajada / cuerpo | 44–48 px | 44 px | 48 px |

Las coordenadas del logo suponen `h = 128,8`; con otro `h`, la `y` inferior es el límite inferior de la zona útil menos `h`.

## Marcadores

Recuadro de borde punteado de 4 px (`#8F1EAE` sobre amarillo o blanco; `#FFCF55` sobre oscuro), radio 24, relleno 32, con el texto del marcador en Poppins 700 de 40 px como mínimo y con el color de texto que corresponda al fondo:

- `[SEÑA: <nombre> · por validar con la comunidad sorda de Talca]`
- `[CIFRA: <qué dato>]`
- `[FOTO: <qué debe mostrar> · con consentimiento]`

Un marcador cuenta como palabras en la imagen.
