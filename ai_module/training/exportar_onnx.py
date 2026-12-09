"""
Exporta el modelo dinámico a ONNX para servirlo con onnxruntime (sin torch).

Por cada checkpoint genera, junto a él, el `.onnx` con forma de entrada fija
(1, T, dim_entrada) y logits de salida (sin softmax: el servidor lo calcula igual
con cualquier motor). La TCN legada (data/models/dinamico_tcn.pt) no trae meta
propio; se escribe su `.meta.json` con `meta_legado`, que el servidor lee sin
torch y que `checkpoint.cargar` ya prefería si existía.

    cd ai_module
    python -m training.exportar_onnx                      # models_saved/dinamico.pt y la TCN legada
    python -m training.exportar_onnx --modelo models_saved/dinamico.pt

Hay que volver a correrlo cada vez que cambie un `.pt` (select_model, add_batch,
train_model): `tests/test_motor_onnx.py` falla si el `.onnx` quedó de otro checkpoint.
"""

from __future__ import annotations

import argparse
import json
import os
import sys
import tempfile
from pathlib import Path

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

import onnx  # noqa: E402
import torch  # noqa: E402

from common.rutas import (DIR_AI, DIR_MODELOS_GUARDADOS, relativa,  # noqa: E402
                           ruta_pt_dentro_de_ai_module)
from models import checkpoint  # noqa: E402
from models.formato_onnx import (FORMATO_ONNX, NOMBRE_ENTRADA, NOMBRE_SALIDA, OPSET,  # noqa: E402
                                 PropiedadesOnnx, serializar_clases, sha256_de)

MODELOS_POR_DEFECTO = (Path(DIR_MODELOS_GUARDADOS) / "dinamico.pt",
                       Path(DIR_AI) / "data" / "models" / "dinamico_tcn.pt")


def asegurar_meta(meta: checkpoint.MetaDinamico, ruta_pt: Path) -> Path:
    """Devuelve el `.meta.json` del checkpoint; si no existe (TCN legada) lo escribe."""
    ruta = Path(checkpoint.ruta_meta(str(ruta_pt)))
    if not ruta.exists():
        ruta.write_text(json.dumps(meta, ensure_ascii=False, indent=2), encoding="utf-8")
    elif checkpoint.leer_meta(ruta) != meta:
        raise ValueError(f"{relativa(str(ruta))} no coincide con el meta de {ruta_pt.name}; "
                         "bórralo o corrígelo antes de exportar")
    return ruta


def exportar(ruta_pt: Path) -> Path:
    """Exporta `ruta_pt` a `<ruta_pt sin extensión>.onnx` y devuelve esa ruta."""
    modelo, meta = checkpoint.cargar(str(ruta_pt))
    ruta_meta = asegurar_meta(meta, ruta_pt)
    ruta_onnx = Path(checkpoint.ruta_onnx(str(ruta_pt)))
    ejemplo = torch.zeros(1, meta["T"], meta["dim_entrada"], dtype=torch.float32)

    with tempfile.TemporaryDirectory() as tmp, torch.no_grad():
        # dynamo=True: el exportador TorchScript quedó obsoleto en torch 2.9.
        programa = torch.onnx.export(modelo, (ejemplo,), dynamo=True, opset_version=OPSET,
                                     input_names=[NOMBRE_ENTRADA], output_names=[NOMBRE_SALIDA])
        if programa is None:
            raise RuntimeError(f"torch.onnx.export no devolvió un programa para {ruta_pt.name}")
        intermedio = Path(tmp) / "modelo.onnx"
        programa.save(str(intermedio))
        modelo_onnx = onnx.load(str(intermedio))

    propiedades = PropiedadesOnnx(formato=FORMATO_ONNX, sha256_pt=sha256_de(ruta_pt),
                                  sha256_meta=sha256_de(ruta_meta),
                                  clases=serializar_clases(meta["clases"]))
    onnx.helper.set_model_props(modelo_onnx, dict(propiedades))
    onnx.checker.check_model(modelo_onnx, full_check=True)
    onnx.save(modelo_onnx, str(ruta_onnx))
    return ruta_onnx


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    parser.add_argument("--modelo", type=ruta_pt_dentro_de_ai_module, nargs="+", default=list(MODELOS_POR_DEFECTO),
                        help="checkpoints .pt a exportar, dentro de ai_module/ (por defecto, los dos del servidor)")
    args = parser.parse_args(argv)
    for ruta_pt in args.modelo:
        ruta_pt = ruta_pt.resolve()
        ruta_onnx = exportar(ruta_pt)
        print(f"[ONNX] {relativa(str(ruta_pt))} → {relativa(str(ruta_onnx))} "
              f"({ruta_onnx.stat().st_size / 1024:.0f} KiB)")
    return 0


if __name__ == "__main__":
    sys.exit(main())
