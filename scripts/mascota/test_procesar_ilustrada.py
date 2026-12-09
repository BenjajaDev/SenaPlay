"""Pruebas mínimas del procesador del Gesti ilustrado. Ejecutar: python3 -m pytest scripts/mascota"""
import json
import sys
from pathlib import Path

from PIL import Image

sys.path.insert(0, str(Path(__file__).resolve().parent))
import procesar_ilustrada as P  # noqa: E402


def test_autoprueba():
    P.autoprueba()


def test_blanco_interior_se_conserva_y_exterior_es_transparente():
    rgba, fondo = P.quitar_fondo(P.imagen_sintetica())
    assert rgba[2, 2, 3] == 0 and fondo[2, 2]
    assert rgba[70, 78, 3] == 255 and tuple(rgba[70, 78, :3]) == (255, 255, 255)


def test_borde_sin_halo_blanco():
    rgba, _ = P.quitar_fondo(P.imagen_sintetica())
    borde = rgba[(rgba[..., 3] > 0) & (rgba[..., 3] < 255)]
    assert len(borde) > 0
    assert (borde[:, 1] > borde[:, 0]).all()  # sigue siendo verde, no blanquecino


def test_procesar_genera_archivos_y_meta(tmp_path):
    entrada = tmp_path / "in"
    entrada.mkdir()
    for pose in P.POSES:
        Image.fromarray(P.imagen_sintetica()).save(entrada / f"{pose}.png")
    ojos = tmp_path / "ojos.json"
    ojos.write_text(json.dumps({"celebra": []}))
    meta, _ = P.procesar(entrada, tmp_path / "out", ojos)
    for pose in P.POSES:
        for sufijo, mult in P.DENSIDADES:
            img = Image.open(tmp_path / "out" / f"gesti_{pose}{sufijo}.png")
            assert img.size == (P.BASE_PX * mult,) * 2 and img.mode == "RGBA"
    assert meta["poses"]["celebra"]["ojos"] == []
    assert len(meta["poses"]["saluda"]["ojos"]) == 1
    ojo = meta["poses"]["saluda"]["ojos"][0]
    assert all(0 <= ojo[k] <= 1 for k in ("cx", "cy", "rx", "ry"))
    assert meta["poses"]["saluda"]["parpado"].startswith("#")
    assert json.loads((tmp_path / "out" / "gesti_meta.json").read_text())["version"] == 1


# ---------------------------------------------------------------------------
# Recoloreado al tricahue y borde
# ---------------------------------------------------------------------------
import numpy as np  # noqa: E402


def _bloques():
    """Fondo blanco con bloques: lima, morado, magenta, amarillo, blanco, gris. Devuelve (rgb, rgba, nombres)."""
    rgb = np.full((60, 120, 3), 255, np.uint8)
    colores = {"lima": (120, 190, 40), "morado": (140, 40, 190), "magenta": (200, 50, 160), "amarillo": (245, 195, 40),
               "blanco": (252, 252, 252), "gris": (150, 150, 150)}
    for i, c in enumerate(colores.values()):
        rgb[10:50, 5 + i * 19:5 + i * 19 + 15] = c
    alfa = np.full(rgb.shape[:2], 255, np.uint8)
    return rgb, np.dstack([rgb, alfa]), list(colores)


def _centro(img, i):
    return tuple(int(v) for v in img[30, 5 + i * 19 + 7, :3])


def test_recoloreo_lima_oliva_morado_azul_magenta_rojo():
    rgb, rgba, nombres = _bloques()
    out = P.recolorear(rgb, rgba, bufanda="original")
    lima, morado, magenta = (np.array(_centro(out, nombres.index(n)), float) for n in ("lima", "morado", "magenta"))
    assert lima[1] > lima[0] > lima[2]  # g > r > b: oliva apagado, no lima brillante
    assert lima[1] < 170  # más oscuro que el lima original (190)
    assert morado[2] > morado[0] + 60 and morado[2] > morado[1]  # azul del tricahue
    assert magenta[0] > magenta[1] + 90 and magenta[0] > magenta[2] + 90  # rojo, ya no magenta


def test_recoloreo_deja_intactos_blanco_gris_y_amarillo():
    rgb, rgba, nombres = _bloques()
    # Polígono lejos de los bloques: el amarillo (vientre) y los neutros se quedan como estaban.
    poligono = [[0.0, 0.0], [0.03, 0.0], [0.03, 0.05], [0.0, 0.05]]
    out = P.recolorear(rgb, rgba, bufanda="violeta", poligono_bufanda=poligono)
    for n in ("blanco", "gris", "amarillo"):
        assert _centro(out, nombres.index(n)) == _centro(rgba, nombres.index(n))
    assert tuple(out[2, 2, :3]) == (255, 255, 255)  # el fondo blanco no cambia


def test_recoloreo_conserva_luminancia_relativa():
    """El sombreado se conserva: más claro/oscuro en el origen sigue siéndolo en el destino."""
    rgb = np.full((20, 40, 3), 255, np.uint8)
    rgb[5:15, 2:12] = (70, 120, 20)  # lima oscuro
    rgb[5:15, 14:24] = (120, 190, 40)  # lima medio
    rgb[5:15, 26:36] = (190, 240, 100)  # lima claro
    rgba = np.dstack([rgb, np.full(rgb.shape[:2], 255, np.uint8)])
    out = P.recolorear(rgb, rgba, bufanda="original")
    luz = [P.rgb_a_lab(out[10, x, :3].astype(float))[0] for x in (7, 19, 31)]
    assert luz[0] < luz[1] < luz[2]


def test_bufanda_violeta_y_dorada_dentro_del_poligono():
    rgb, rgba, nombres = _bloques()
    i = nombres.index("amarillo")
    x0, x1 = (5 + i * 19) / 120, (5 + i * 19 + 15) / 120
    poligono = [[x0 - 0.01, 0.05], [x1 + 0.01, 0.05], [x1 + 0.01, 0.95], [x0 - 0.01, 0.95]]
    violeta = P.recolorear(rgb, rgba, bufanda="violeta", poligono_bufanda=poligono)
    r, g, b = _centro(violeta, i)
    assert b > g + 40 and r > g + 20  # violeta de marca, no amarillo
    dorada = P.recolorear(rgb, rgba, bufanda="dorada", poligono_bufanda=poligono)
    r, g, b = _centro(dorada, i)
    assert r > 200 and g > 150 and b < 140  # sigue dorado
    assert _centro(violeta, nombres.index("blanco")) == _centro(rgba, nombres.index("blanco"))  # fuera: igual


def test_bufanda_original_no_toca_el_amarillo():
    rgb, rgba, nombres = _bloques()
    out = P.recolorear(rgb, rgba, bufanda="original", poligono_bufanda=[[0, 0], [1, 0], [1, 1], [0, 1]])
    assert _centro(out, nombres.index("amarillo")) == _centro(rgba, nombres.index("amarillo"))


def test_sin_halo_en_la_transicion_lima_amarillo():
    """En la costura entre dos tonos vecinos no aparecen colores ajenos (azulados o violáceos)."""
    rgb = np.full((20, 60, 3), 255, np.uint8)
    rgb[:, 5:28] = (120, 190, 40)
    rgb[:, 32:55] = (245, 195, 40)
    for j in range(4):
        t = (j + 0.5) / 4
        rgb[:, 28 + j] = (np.array((120, 190, 40)) * (1 - t) + np.array((245, 195, 40)) * t).round()
    rgba = np.dstack([rgb, np.full(rgb.shape[:2], 255, np.uint8)])
    out = P.recolorear(rgb, rgba, bufanda="original")
    for x in range(26, 34):
        r, g, b = (int(v) for v in out[10, x, :3])
        assert b < 140 and b < g  # nunca azulado ni violáceo en la costura


def test_config_poligono_por_pose_y_compatibilidad_con_ojos_json(tmp_path):
    cfg = tmp_path / "config.json"
    cfg.write_text(json.dumps({"ojos": {"celebra": []}, "bufanda": {"saluda": {"poligono": [[0, 0], [1, 0], [1, 1]]}}}))
    c = P.leer_config(cfg)
    assert c["bufanda"]["saluda"]["poligono"][1] == [1, 0] and P.leer_ojos_manuales(c, "celebra", 10, 10) == []
    viejo = tmp_path / "ojos.json"
    viejo.write_text(json.dumps({"_ayuda": "x", "celebra": []}))
    assert P.leer_ojos_manuales(P.leer_config(viejo), "celebra", 10, 10) == []
    assert P.leer_ojos_manuales(P.leer_config(viejo), "saluda", 10, 10) is None
    real = P.leer_config(P.CONFIG_POR_DEFECTO)  # el config del repo trae un polígono por pose
    assert set(real["bufanda"]) == set(P.POSES)


def _figura(n=100):
    px = np.zeros((n, n, 4), np.uint8)
    yy, xx = np.mgrid[0:n, 0:n]
    px[np.hypot(xx - n / 2, yy - n / 2) <= n / 4] = (120, 190, 40, 255)
    px[2:5, 2:5] = (255, 200, 0, 255)  # mota suelta: no debe llevar borde
    return Image.fromarray(px, "RGBA")


def test_borde_violeta_rodea_la_silueta_con_antialias():
    out = np.asarray(P.agregar_borde(_figura(), "violeta"))
    ancho = P.BORDE_CAPAS["violeta"][0][0] * 100
    assert tuple(out[50, 50 + 26, :3]) == (0x8F, 0x1E, 0xAE) and out[50, 50 + 26, 3] == 255
    assert out[50, 50 + 25 + int(ancho) + 3, 3] == 0
    parcial = out[(out[..., 3] > 0) & (out[..., 3] < 255)]
    assert len(parcial) > 0
    assert (np.abs(parcial[:, 0].astype(int) - 0x8F) < 12).all()  # el borde suave sigue siendo violeta
    assert tuple(out[50, 50]) == (120, 190, 40, 255)  # la silueta queda intacta encima
    assert out[1, 1, 3] == 0 and out[6, 6, 3] == 0  # la mota suelta no recibe borde


def test_borde_violeta_blanco_tiene_filete_blanco_afuera():
    out = np.asarray(P.agregar_borde(_figura(200), "violeta-blanco"))
    fila = out[100, 100 + 50:, :]
    violeta = [i for i, p in enumerate(fila) if p[3] == 255 and tuple(p[:3]) == (0x8F, 0x1E, 0xAE)]
    blanco = [i for i, p in enumerate(fila) if p[3] == 255 and tuple(p[:3]) == (255, 255, 255)]
    assert violeta and blanco and max(violeta) < min(blanco)  # primero violeta, después blanco


def test_borde_blanco_y_ninguno():
    img = _figura()
    assert tuple(np.asarray(P.agregar_borde(img, "blanco"))[50, 76, :3]) == (255, 255, 255)
    assert np.array_equal(np.asarray(P.agregar_borde(img, "ninguno")), np.asarray(img))


def test_procesar_con_variantes_cabe_en_el_lienzo(tmp_path):
    entrada = tmp_path / "in"
    entrada.mkdir()
    for pose in P.POSES:
        Image.fromarray(P.imagen_sintetica()).save(entrada / f"{pose}.png")
    meta, _ = P.procesar(entrada, tmp_path / "out", None, bufanda="dorada", borde="violeta-blanco")
    img = np.asarray(Image.open(tmp_path / "out" / "gesti_saluda@3x.png"))
    assert (img[0, :, 3] == 0).all() and (img[-1, :, 3] == 0).all() and (img[:, 0, 3] == 0).all() and (img[:, -1, 3] == 0).all()
    assert meta["altoCuerpo"] <= P.ALTO_CUERPO
