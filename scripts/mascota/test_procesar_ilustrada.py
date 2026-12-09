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
