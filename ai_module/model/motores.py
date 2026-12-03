"""
Motores de inferencia del modelo dinámico: lo único que cambia entre servir con
PyTorch o con onnxruntime.

Un motor recibe la entrada ya preprocesada, una secuencia (T, F), y devuelve los
logits (C,). Todo lo demás (preprocesamiento, softmax, ranking, barreras) es
igual para los dos y vive en `model.predict`, así el servidor no sabe qué motor
corre. Cada motor importa su biblioteca recién al construirse: con el motor ONNX
el proceso no llega a importar torch.
"""

from __future__ import annotations

from pathlib import Path
from typing import TYPE_CHECKING, Literal, Protocol

import numpy as np
import numpy.typing as npt

from model.predict import ModeloInvalido
from models.checkpoint import MetaDinamico
from models.formato_onnx import FORMATO_ONNX, NOMBRE_ENTRADA, NOMBRE_SALIDA, serializar_clases, sha256_de

if TYPE_CHECKING:
    import onnxruntime as ort
    import torch.nn as nn

NombreMotor = Literal["torch", "onnx"]
Entrada = npt.NDArray[np.float32]
Logits = npt.NDArray[np.float32]


class MotorInferencia(Protocol):
    @property
    def nombre(self) -> NombreMotor: ...

    def logits(self, entrada: Entrada) -> Logits:
        """Logits (C,) de una secuencia preprocesada (T, F), sin softmax."""
        ...


class MotorTorch:
    """Sirve el checkpoint `.pt` con PyTorch (en CPU, modo eval y sin gradientes)."""

    nombre: NombreMotor = "torch"
    meta: MetaDinamico

    def __init__(self, ruta_pt: Path):
        if not ruta_pt.is_file():
            raise FileNotFoundError(f"Modelo dinámico no encontrado en: {ruta_pt}")
        from models import checkpoint

        modelo, self.meta = checkpoint.cargar(str(ruta_pt))
        self._modelo: nn.Module = modelo

    def logits(self, entrada: Entrada) -> Logits:
        import torch

        with torch.no_grad():
            salida = self._modelo(torch.from_numpy(entrada).unsqueeze(0))  # (1, T, F) → (1, C)
        return salida[0].numpy().astype(np.float32, copy=False)


class MotorOnnx:
    """
    Sirve el `.onnx` exportado por training/exportar_onnx.py con onnxruntime (CPU).

    Al cargar comprueba que el `.onnx` corresponde al meta que usa el servidor
    (formato, SHA-256 del meta, clases y forma de la entrada); si no, lanza
    `ModeloInvalido` y el servidor no arranca. `InferenceSession.run` es seguro entre
    hilos, así que una sola sesión atiende todas las peticiones.
    """

    nombre: NombreMotor = "onnx"

    def __init__(self, ruta_onnx: Path, meta: MetaDinamico, ruta_meta: Path, hilos: int):
        import onnxruntime as ort

        if not ruta_onnx.is_file():
            raise FileNotFoundError(f"Modelo ONNX no encontrado en: {ruta_onnx}")
        opciones = ort.SessionOptions()
        opciones.intra_op_num_threads = hilos
        opciones.inter_op_num_threads = 1
        sesion = ort.InferenceSession(str(ruta_onnx), sess_options=opciones,
                                      providers=["CPUExecutionProvider"])
        self._validar(sesion, ruta_onnx, meta, ruta_meta)
        self._sesion = sesion
        self._forma = (meta["T"], meta["dim_entrada"])

    @staticmethod
    def _validar(sesion: ort.InferenceSession, ruta_onnx: Path, meta: MetaDinamico,
                 ruta_meta: Path) -> None:
        def exigir(condicion: bool, problema: str) -> None:
            if not condicion:
                raise ModeloInvalido(f"{ruta_onnx.name} no corresponde al modelo configurado: "
                                     f"{problema}")

        propiedades = sesion.get_modelmeta().custom_metadata_map
        exigir(propiedades.get("formato") == FORMATO_ONNX,
               f"formato {propiedades.get('formato')!r}, no {FORMATO_ONNX!r}")
        exigir(propiedades.get("sha256_meta") == sha256_de(ruta_meta),
               f"se exportó con otro {ruta_meta.name} (vuelve a correr "
               "python -m training.exportar_onnx)")
        exigir(propiedades.get("clases") == serializar_clases(meta["clases"]),
               "las clases del .onnx no son las del meta")
        entradas, salidas = sesion.get_inputs(), sesion.get_outputs()
        exigir(len(entradas) == 1 and entradas[0].name == NOMBRE_ENTRADA
               and len(salidas) == 1 and salidas[0].name == NOMBRE_SALIDA,
               f"se esperaba una entrada «{NOMBRE_ENTRADA}» y una salida «{NOMBRE_SALIDA}»")
        esperada = [1, meta["T"], meta["dim_entrada"]]
        exigir(list(entradas[0].shape) == esperada,
               f"la entrada es {entradas[0].shape}, no {esperada}")

    def logits(self, entrada: Entrada) -> Logits:
        if entrada.shape != self._forma:
            raise ValueError(f"Se esperaba una entrada {self._forma}, llegó {entrada.shape}")
        lote = np.ascontiguousarray(entrada, dtype=np.float32)[np.newaxis]
        salida = self._sesion.run([NOMBRE_SALIDA], {NOMBRE_ENTRADA: lote})[0]
        return np.asarray(salida[0], dtype=np.float32)
