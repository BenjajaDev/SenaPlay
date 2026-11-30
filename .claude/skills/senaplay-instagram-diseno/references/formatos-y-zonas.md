# Formatos, zonas y medidas

Todo en píxeles del lienzo (ancho 1080). `scripts/reglas.mjs` calcula estas mismas cifras; si cambian aquí, cambian allá.

## Zonas

- **Zona segura:** lo que se ve siempre. Es el recorte central 3:4 de la grilla del perfil y, en stories y reels, el área fuera de la franja de interfaz (14 % arriba y abajo). Si las dos aplican, gana la más estricta.
- **Zona útil:** la zona segura menos un margen de **6 % del ancho (64,8 px)** por lado. Todo texto vive aquí y el logo va en una de sus esquinas.
- Lo decorativo (fondos, círculos, degradados) puede salir de la zona útil y sangrar fuera del lienzo. El texto y el logo, nunca.

| Formato | Lienzo | Zona segura | Zona útil (x · y) | Ancho útil |
|---|---|---|---|---|
| `post` 4:5 (preferido) | 1080×1350 | x 33,75–1046,25 | x 98,55–981,45 · y 64,8–1285,2 | 882,9 |
| `cuadrado` 1:1 | 1080×1080 | x 135–945 | x 199,8–880,2 · y 64,8–1015,2 | 680,4 |
| `story` 9:16 (story, reel, portada de reel) | 1080×1920 | y 268,8–1651,2 | x 64,8–1015,2 · y 333,6–1586,4 | 950,4 |

El cuadrado pierde 135 px por lado en la grilla: su texto queda angosto. Úsalo solo si lo piden; por defecto, post 4:5.

## Logo

Ancho entre **129,6 y 172,8 px** (12–16 %); por defecto **151,2 px (14 %)**. Alto = ancho × proporción del SVG oficial (`alto/ancho` de su `viewBox`; con el logotipo actual, ≈ 0,852 → 128,8 px). El verificador compara la caja contra el `viewBox` con un margen de ±2 %.

Coordenadas de la esquina superior izquierda de la caja `<image id="logo">` con ancho `w` y alto `h`:

| Formato | Sup. izquierda | Sup. derecha | Inf. izquierda | Inf. derecha |
|---|---|---|---|---|
| `post` | 98,55 · 64,8 | 981,45−w · 64,8 | 98,55 · 1285,2−h | 981,45−w · 1285,2−h |
| `cuadrado` | 199,8 · 64,8 | 880,2−w · 64,8 | 199,8 · 1015,2−h | 880,2−w · 1015,2−h |
| `story` | 64,8 · 333,6 | 1015,2−w · 333,6 | 64,8 · 1586,4−h | 1015,2−w · 1586,4−h |

Con `w = 151,2` y `h = 128,8`: post sup. derecha = `830,25 · 64,8`; cuadrado inf. derecha = `729 · 886,4`; story sup. izquierda = `64,8 · 333,6`.

## Escala tipográfica (Poppins)

| Rol | Peso | Tamaño | Interlineado | Notas |
|---|---|---|---|---|
| Display (portada, gancho) | 900 Black | 96–128 (story hasta 140) | 1,1 | tracking −1 %; máx. 3 líneas |
| Título | 800 ExtraBold / 700 Bold | 64–88 | 1,15 | máx. 3 líneas |
| Antetítulo | 700 Bold | 40–44 | — | MAYÚSCULAS, tracking +8 %, máx. 3 palabras |
| Cuerpo | 500 Medium | 44–52 | 1,3 | máx. 3 líneas |
| Botón / invitación | 700 Bold | 44 | — | en píldora `rx = alto/2` |
| Nota, crédito, numeración | 600 SemiBold | 40 | — | mínimo absoluto |

- Nada bajo **40 px**. Alineación a la izquierda por defecto; centrado solo en piezas de una frase.
- Ancho medio de un carácter en Poppins: ≈ 0,62 em en 900 y ≈ 0,58 em en 500. Úsalo para estimar cortes de línea y luego confirma en el PNG.
- Saltos de línea manuales con `<tspan x="…" dy="…">`; `dy` = tamaño × interlineado.

## Texto grande y contraste

El teléfono muestra el lienzo a unos 390 px CSS (factor 0,36). El «texto grande» de WCAG equivale a **≥ 52 px en negrita (700+)** o **≥ 67 px en regular**: exige 3:1. Todo lo demás, 4,5:1. El verificador mide contra el peor píxel del fondo bajo cada texto.

## Espaciado

Múltiplos de 8 px (la escala `spacing` de la app ×2): 16, 24, 32, 48, 64, 96. Radios: 24 (paneles), 44 (píldoras de 88 de alto). Separación título → cuerpo ≥ 48 px; bloque de texto → borde de panel ≥ 48 px.
