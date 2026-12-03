"""
Formato del modelo dinámico exportado a ONNX (`dinamico.onnx`).

El `.onnx` lleva en sus `metadata_props` de dónde salió, para que el servidor
no sirva un modelo que ya no corresponde a su `.pt` ni a su meta:

    formato      versión de este formato
    sha256_pt    SHA-256 del checkpoint `.pt` desde el que se exportó
    sha256_meta  SHA-256 del `.meta.json` contiguo (el que lee el servidor)
    clases       lista JSON de las clases, en el orden de los logits

La entrada es `entrada` con forma fija (1, T, dim_entrada) y la salida `logits`
(1, C), sin softmax. No importa torch ni onnx: lo usan el exportador y el servidor.
"""

from __future__ import annotations

import hashlib
import json
from pathlib import Path
from typing import TypedDict

FORMATO_ONNX = "senaplay-onnx/1"
OPSET = 18
NOMBRE_ENTRADA = "entrada"
NOMBRE_SALIDA = "logits"


class PropiedadesOnnx(TypedDict):
    formato: str
    sha256_pt: str
    sha256_meta: str
    clases: str


def sha256_de(ruta: Path) -> str:
    return hashlib.sha256(ruta.read_bytes()).hexdigest()


def serializar_clases(clases: list[str]) -> str:
    return json.dumps(clases, ensure_ascii=False)
