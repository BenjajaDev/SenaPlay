# Logos oficiales de SeñaPlay

Fuente única de los logos para piezas gráficas (redes, presentaciones, documentos). La skill `senaplay-instagram-diseno` y su verificador (`pieza.mjs`) los buscan aquí por nombre.

| Archivo | Qué es | Va sobre |
|---|---|---|
| `senaplay_logotipo_oscuro.svg` | manos moradas + «SeñaPlay» amarillo | fondo oscuro `#140A1A` o morado |
| `senaplay_logotipo_claro.svg` | manos amarillas + «SeñaPlay» morado | fondo blanco o amarillo |
| `senaplay_icono_oscuro.svg` | ícono sobre tile amarillo | usos de ícono (avatar, app) |
| `senaplay_icono_claro.svg` | ícono sobre tile morado | usos de ícono (avatar, app) |

Requisitos de los SVG:

- `viewBox` ajustado al dibujo, sin margen interno: el verificador mide la caja del logo y calcula su proporción a partir del `viewBox`.
- Texto convertido a trazos (no depende de fuentes instaladas).
- No se editan. Si cambia la marca, se reemplazan los cuatro archivos a la vez.

Las versiones PNG de `assets/` son para la app (ícono, splash) y no sirven para piezas: tienen fondo opaco y margen.
