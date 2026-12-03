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

from models.checkpoint import MetaDinamico

if TYPE_CHECKING:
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
