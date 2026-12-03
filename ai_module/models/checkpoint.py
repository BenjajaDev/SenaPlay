"""
Formato del modelo dinámico exportado.

    models_saved/dinamico.pt         {"estado": state_dict, "meta": {...}}
    models_saved/dinamico.meta.json  el mismo "meta", legible

El meta lleva todo lo necesario para reconstruir el modelo y su
preprocesamiento sin mirar el código de entrenamiento: arquitectura,
hiperparámetros, clases en orden, T, feature_spec_version y parámetros de
normalización (la FeatureSpec completa).

`leer_meta` lee el meta legible (`.meta.json`) sin importar torch: el servidor
con onnxruntime lo usa para no arrastrar torch.

También sabe cargar el checkpoint legado de scripts/train_model.py
(`data/models/dinamico_tcn.pt`), traduciéndolo a un meta equivalente:
TCN legada + FeatureSpec 1.0.
"""

from __future__ import annotations

import json
import os
from collections.abc import Mapping
from pathlib import Path
from typing import TYPE_CHECKING, NotRequired, TypedDict, cast

if TYPE_CHECKING:
    import torch.nn as nn

FORMATO = "oratiolingo-dinamico/1"


class MetaDinamico(TypedDict):
    """El meta de un modelo dinámico: lo necesario para reconstruirlo y preprocesar."""

    formato: str
    arquitectura: str
    hiperparametros: dict[str, object]
    clases: list[str]
    T: int
    dim_entrada: int
    feature_spec_version: str
    preprocesamiento: dict[str, object]


_TIPOS_META: dict[str, type] = {
    "formato": str, "arquitectura": str, "hiperparametros": dict, "clases": list, "T": int,
    "dim_entrada": int, "feature_spec_version": str, "preprocesamiento": dict,
}


def validar_meta(meta: object, origen: str) -> MetaDinamico:
    """Comprueba claves y tipos del meta; `origen` (archivo o checkpoint) va en el mensaje."""
    if not isinstance(meta, dict):
        raise ValueError(f"{origen}: el meta debe ser un objeto JSON, no {type(meta).__name__}")
    faltan = sorted(set(_TIPOS_META) - set(meta))
    if faltan:
        raise ValueError(f"{origen}: al meta le faltan las claves {faltan}")
    for clave, tipo in _TIPOS_META.items():
        valor = meta[clave]
        # bool es subclase de int: «T: true» no es un largo de secuencia.
        if not isinstance(valor, tipo) or isinstance(valor, bool):
            raise ValueError(f"{origen}: «{clave}» debe ser {tipo.__name__}, "
                             f"llegó {type(valor).__name__}")
    if not all(isinstance(clase, str) for clase in meta["clases"]):
        raise ValueError(f"{origen}: «clases» debe ser una lista de textos")
    # Las claves extra (métricas, fechas…) se conservan: el meta se reescribe tal cual.
    return cast(MetaDinamico, meta)


def leer_meta(ruta: Path) -> MetaDinamico:
    """Lee y valida un `.meta.json`, sin torch. ValueError si falta una clave o un tipo no calza."""
    try:
        contenido = json.loads(ruta.read_text(encoding="utf-8"))
    except json.JSONDecodeError as error:
        raise ValueError(f"{ruta}: no es un JSON válido ({error})") from None
    return validar_meta(contenido, str(ruta))


def ruta_meta(ruta_pt: str) -> str:
    return os.path.splitext(ruta_pt)[0] + ".meta.json"


def ruta_onnx(ruta_pt: str) -> str:
    return os.path.splitext(ruta_pt)[0] + ".onnx"


class PayloadLegado(TypedDict):
    """Lo que guarda scripts/train_model.py en data/models/dinamico_tcn.pt."""

    estado: Mapping[str, object]
    etiquetas: list[str]
    longitud_secuencia: int
    entrada: NotRequired[int]


def meta_legado(payload: PayloadLegado) -> MetaDinamico:
    from model.tcn import CONFIG_LEGADA
    from preprocessing.spec import FeatureSpec

    spec = FeatureSpec.v1(T=int(payload["longitud_secuencia"]))
    return {
        "formato": "legado",
        "arquitectura": "tcn",
        "hiperparametros": {k: v for k, v in CONFIG_LEGADA.items() if k != "arquitectura"},
        "clases": list(payload["etiquetas"]),
        "T": spec.T,
        "dim_entrada": int(payload.get("entrada", spec.dim_base)),
        "feature_spec_version": spec.version,
        "preprocesamiento": spec.a_config(),
    }


def construir_desde_meta(meta: MetaDinamico) -> nn.Module:
    from models.factory import construir_modelo

    cfg = {"arquitectura": meta["arquitectura"], **meta["hiperparametros"]}
    return construir_modelo(cfg, entrada=int(meta["dim_entrada"]), clases=len(meta["clases"]))


def cargar(ruta_pt: str) -> tuple[nn.Module, MetaDinamico]:
    """Devuelve (modelo en modo eval, meta)."""
    import torch

    # weights_only: un .pt con objetos arbitrarios podría ejecutar código al
    # cargarse; los checkpoints de SeñaPlay solo traen tensores y tipos básicos.
    payload = torch.load(ruta_pt, map_location="cpu", weights_only=True)
    if "meta" in payload:
        meta = validar_meta(payload["meta"], ruta_pt)
    elif os.path.exists(ruta_meta(ruta_pt)):
        meta = leer_meta(Path(ruta_meta(ruta_pt)))
    else:
        meta = meta_legado(payload)
    modelo = construir_desde_meta(meta)
    modelo.load_state_dict(payload["estado"])
    return modelo.eval(), meta


def guardar(modelo, meta: dict, ruta_pt: str) -> None:
    import torch

    meta = {"formato": FORMATO, **meta}
    os.makedirs(os.path.dirname(os.path.abspath(ruta_pt)), exist_ok=True)
    torch.save({"estado": modelo.state_dict(), "meta": meta}, ruta_pt)
    with open(ruta_meta(ruta_pt), "w", encoding="utf-8") as f:
        json.dump(meta, f, ensure_ascii=False, indent=2)
