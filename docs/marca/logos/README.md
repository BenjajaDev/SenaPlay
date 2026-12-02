# Logos oficiales de SeñaPlay

Fuente única de los logos para piezas gráficas (redes, presentaciones, documentos). Las skills `senaplay-instagram-diseno` y `senaplay-bocetos-design` y sus scripts los buscan aquí por nombre.

| Archivo | Qué es | Va sobre |
|---|---|---|
| `senaplay_logotipo_oscuro.svg` | manos moradas + «SeñaPlay» amarillo | fondo oscuro `#140A1A` o morado |
| `senaplay_logotipo_claro.svg` | manos amarillas + «SeñaPlay» morado | fondo blanco o amarillo |
| `senaplay_icono_oscuro.svg` | ícono sobre tile amarillo | usos de ícono (avatar, app) |
| `senaplay_icono_claro.svg` | ícono sobre tile morado | usos de ícono (avatar, app) |

Los SVG no se editan. Si cambia la marca, se reemplazan los cuatro archivos a la vez.

## Margen interno de los logotipos

Cada logotipo es un cuadrado de 1024 × 1024 con el dibujo en el centro y márgenes vacíos. El dibujo ocupa `x 153,75–869,75` e `y 219–829` (716 × 610). Las reglas de tamaño y de esquina de las piezas se miden sobre el dibujo, así que las skills usan esa caja: `scripts/pieza.mjs` ajusta el `viewBox` al incrustar el logo, y `node .claude/skills/senaplay-instagram-diseno/scripts/pieza.mjs ajustar-logos <carpeta>` deja copias ajustadas para subir a Claude Design. Solo cambia el `viewBox`; las formas no se tocan.
