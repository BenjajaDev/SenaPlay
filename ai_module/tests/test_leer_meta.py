"""models.checkpoint.leer_meta: lee y valida el meta sin importar torch."""

import json
import subprocess
import sys
from pathlib import Path

import pytest

from models.checkpoint import MetaDinamico, leer_meta

DIR_MODULO = Path(__file__).resolve().parent.parent
META_REAL = DIR_MODULO / "models_saved" / "dinamico.meta.json"


def _meta_valido() -> dict[str, object]:
    return {"formato": "x/1", "arquitectura": "tcn", "hiperparametros": {}, "clases": ["a", "b"],
            "T": 30, "dim_entrada": 8, "feature_spec_version": "2.0", "preprocesamiento": {}}


def _escribir(ruta: Path, contenido: object) -> Path:
    ruta.write_text(json.dumps(contenido), encoding="utf-8")
    return ruta


def test_lee_el_meta_real() -> None:
    meta: MetaDinamico = leer_meta(META_REAL)
    assert meta["T"] == 30 and meta["dim_entrada"] == 1577
    assert meta["clases"][-1] == "ninguna"


def test_conserva_las_claves_extra(tmp_path: Path) -> None:
    contenido = {**_meta_valido(), "metricas": {"f1": 0.9}}
    assert dict(leer_meta(_escribir(tmp_path / "m.json", contenido))) == contenido


@pytest.mark.parametrize("clave", sorted(_meta_valido()))
def test_falta_una_clave(tmp_path: Path, clave: str) -> None:
    contenido = _meta_valido()
    del contenido[clave]
    with pytest.raises(ValueError, match=clave):
        leer_meta(_escribir(tmp_path / "m.json", contenido))


@pytest.mark.parametrize("clave,valor", [("T", "30"), ("T", True), ("clases", "ab"),
                                         ("clases", ["a", 1]), ("hiperparametros", []),
                                         ("arquitectura", 3)])
def test_tipo_incorrecto(tmp_path: Path, clave: str, valor: object) -> None:
    contenido = {**_meta_valido(), clave: valor}
    with pytest.raises(ValueError, match="debe ser"):
        leer_meta(_escribir(tmp_path / "m.json", contenido))


def test_no_es_un_objeto(tmp_path: Path) -> None:
    with pytest.raises(ValueError, match="objeto JSON"):
        leer_meta(_escribir(tmp_path / "m.json", [1, 2]))


def test_json_roto(tmp_path: Path) -> None:
    ruta = tmp_path / "m.json"
    ruta.write_text("{no", encoding="utf-8")
    with pytest.raises(ValueError, match="JSON válido"):
        leer_meta(ruta)


def test_leer_meta_no_importa_torch() -> None:
    codigo = ("import sys\nfrom pathlib import Path\nfrom models.checkpoint import leer_meta\n"
              f"leer_meta(Path({str(META_REAL)!r}))\nprint('torch' in sys.modules)")
    resultado = subprocess.run([sys.executable, "-c", codigo], cwd=DIR_MODULO,
                               capture_output=True, text=True, timeout=120)
    assert resultado.returncode == 0, resultado.stderr[-1500:]
    assert resultado.stdout.strip() == "False"
