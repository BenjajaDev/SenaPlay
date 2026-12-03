"""Validación de `--modelo` en training/exportar_onnx.py (sin torch)."""

import argparse
import os
from pathlib import Path

import pytest

from common.rutas import DIR_AI, DIR_MODELOS_GUARDADOS, ruta_pt_dentro_de_ai_module


def test_acepta_los_modelos_por_defecto() -> None:
    for ruta in (Path(DIR_MODELOS_GUARDADOS) / "dinamico.pt",
                 Path(DIR_AI) / "data" / "models" / "dinamico_tcn.pt"):
        assert ruta_pt_dentro_de_ai_module(str(ruta)) == ruta.resolve()


def test_ruta_relativa_se_resuelve_desde_el_directorio_actual(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.chdir(DIR_AI)
    assert ruta_pt_dentro_de_ai_module("models_saved/dinamico.pt") == \
        (Path(DIR_AI) / "models_saved" / "dinamico.pt").resolve()


@pytest.mark.parametrize("valor", ["../../etc/passwd", "../fuera.pt", "/etc/passwd", "/tmp/modelo.pt"])
def test_rechaza_rutas_fuera_de_ai_module(valor: str, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.chdir(DIR_AI)
    with pytest.raises(argparse.ArgumentTypeError, match="fuera de ai_module"):
        ruta_pt_dentro_de_ai_module(valor)


def test_rechaza_archivo_que_no_es_pt() -> None:
    with pytest.raises(argparse.ArgumentTypeError, match=r"no es un checkpoint \.pt"):
        ruta_pt_dentro_de_ai_module(str(Path(DIR_AI) / "requirements-test.txt"))


def test_rechaza_enlace_simbolico_que_apunta_afuera(tmp_path: Path) -> None:
    objetivo = tmp_path / "afuera.pt"
    objetivo.write_bytes(b"")
    enlace = Path(DIR_AI) / "models_saved" / "_enlace_de_prueba.pt"
    try:
        os.symlink(objetivo, enlace)
    except OSError:
        pytest.skip("no se pueden crear enlaces simbólicos")
    try:
        with pytest.raises(argparse.ArgumentTypeError, match="fuera de ai_module"):
            ruta_pt_dentro_de_ai_module(str(enlace))
    finally:
        enlace.unlink()
