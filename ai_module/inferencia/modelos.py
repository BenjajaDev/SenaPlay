"""
Fábrica del modelo dinámico: el único lugar que conoce los adaptadores y los
motores concretos.
"""

from __future__ import annotations

from typing import TYPE_CHECKING

from inferencia.ajustes import Ajustes
from inferencia.puerto import ModeloDinamico

if TYPE_CHECKING:
    from model.motores import MotorInferencia
    from models.checkpoint import MetaDinamico


def _cargar_motor(ajustes: Ajustes) -> tuple[MetaDinamico, MotorInferencia]:
    """El meta y el motor que pide MOTOR_INFERENCIA; con onnx no se importa torch."""
    if ajustes.motor_inferencia == "onnx":
        from model.motores import MotorOnnx
        from models.checkpoint import leer_meta

        meta = leer_meta(ajustes.ruta_meta_dinamico)
        return meta, MotorOnnx(ajustes.ruta_onnx_dinamico, meta, ajustes.ruta_meta_dinamico,
                               ajustes.hilos_onnx)
    from model.motores import MotorTorch

    motor = MotorTorch(ajustes.ruta_modelo_dinamico)
    return motor.meta, motor


def cargar_modelo_dinamico(ajustes: Ajustes) -> ModeloDinamico:
    """
    Carga el modelo que pide MODELO_DINAMICO con el motor de MOTOR_INFERENCIA. Lanza
    model.predict.ModeloInvalido si el archivo no es ese modelo (por ejemplo,
    RUTA_MODELO_TCN apunta al modelo exportado, o el .onnx no calza con su meta).
    """
    from model.predict import ModeloExportado, TCNLegado

    meta, motor = _cargar_motor(ajustes)
    if ajustes.modelo_dinamico == "tcn":
        from scripts.dataset_config_utils import cargar_config
        return TCNLegado(meta, motor, cargar_config()["extraccion"])
    return ModeloExportado(meta, motor)
