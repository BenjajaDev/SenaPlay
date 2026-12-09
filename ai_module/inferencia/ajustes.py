"""
Ajustes del servidor de IA, validados al arrancar (pydantic-settings).

Todo lo configurable del servidor vive en `Ajustes`: qué modelo dinámico se
sirve, de dónde se cargan los modelos y los límites de entrada. Cada campo se
lee de la variable de entorno con su nombre en mayúsculas (MODELO_DINAMICO,
RUTA_MODELO_TCN, MAX_CUADROS_VIDEO…). Si un valor no es válido o falta un
archivo, el servidor no arranca: es preferible a servir en silencio otro
modelo, o ninguno.

    MODELO_DINAMICO=tcn   TCN legada con la clase «ninguna» (producción, por defecto)
    MODELO_DINAMICO=exportado
                          modelo exportado por training/select_model.py
                          (models_saved/dinamico.pt; TCN, GRU o LSTM con features 2.0)
    MODELO_DINAMICO=lstm  alias de «exportado» (mismo archivo y adaptador)

    RESERVA_DETECTORES=2    detectores de MediaPipe precalentados (0 a 8; 0 los crea en
                            cada petición, como antes de existir la reserva)

    MOTOR_INFERENCIA=torch  calcula los logits con PyTorch desde el .pt (por defecto)
    MOTOR_INFERENCIA=onnx   los calcula con onnxruntime desde el .onnx y el .meta.json
                            contiguos al .pt (python -m training.exportar_onnx); el
                            servidor no importa torch. HILOS_ONNX fija los hilos de CPU.
"""

from __future__ import annotations

import importlib.util
import os
from pathlib import Path
from typing import Literal, Self

from pydantic import Field, PositiveInt, ValidationError, field_validator, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

from models.checkpoint import ruta_meta, ruta_onnx

DIR_MODULO = Path(__file__).resolve().parent.parent  # ai_module/

MIB = 1024 * 1024


class AjustesInvalidos(RuntimeError):
    """La configuración del servidor no es válida; el mensaje dice qué variable y por qué."""


class Ajustes(BaseSettings):
    # case_sensitive=False aplica al NOMBRE de la variable de entorno, no a su
    # valor: MODELO_DINAMICO=TCN se rechaza (los valores válidos son tcn | exportado | lstm).
    model_config = SettingsConfigDict(case_sensitive=False, extra="ignore",
                                      validate_default=True)

    modelo_dinamico: Literal["tcn", "exportado", "lstm"] = "tcn"
    ruta_modelo_tcn: Path = Path("data/models/dinamico_tcn.pt")
    ruta_modelo_exportado: Path = Path("models_saved/dinamico.pt")
    motor_inferencia: Literal["torch", "onnx"] = "torch"
    # Hilos de CPU de onnxruntime por operador. 1 por defecto: el Space tiene pocos
    # núcleos y MediaPipe ya usa los suyos.
    hilos_onnx: PositiveInt = 1
    ruta_modelo_estatico: Path = Path("models_saved/estatico.pkl")
    # En el despliegue (Dockerfile) el estático se carga al arrancar: si no, la
    # primera seña de cada arranque espera varios segundos y la app la da por
    # perdida (timeout de 2,5 s del estático). El dinámico se carga siempre.
    precargar_modelos: bool = False
    # Detectores de MediaPipe que se mantienen listos (creados en segundo plano; cada
    # uno sirve para una sola petición, ver preprocessing/detectores.py). Crear uno
    # cuesta ~160 ms de cada petición dinámica; 0 los crea al recibirla. Cada detector
    # guardado ocupa memoria: ver docs/05-despliegue.md.
    reserva_detectores: int = Field(default=2, ge=0, le=8)

    # ── Límites de entrada (ver docs/ai/integracion_diseno.md §6) ──
    # El visor manda tramos de ≤ 3,4 s a 15 fps (~51 cuadros) y clips de ≤ 4 s:
    # los valores por defecto dejan holgura amplia sobre eso.
    max_cuadros_tramo: PositiveInt = 120
    # Cuadros muestreados del video (los que pasan por MediaPipe): 10 s a 30 fps.
    max_cuadros_video: PositiveInt = 300
    max_bytes_cuadro: PositiveInt = 256 * 1024
    max_bytes_video: PositiveInt = 8 * MIB
    max_bytes_cuerpo_frames: PositiveInt = 8 * MIB
    max_bytes_cuerpo_video: PositiveInt = 9 * MIB
    max_bytes_cuerpo: PositiveInt = 1 * MIB

    @field_validator("ruta_modelo_tcn", "ruta_modelo_exportado", "ruta_modelo_estatico")
    @classmethod
    def _desde_el_modulo(cls, ruta: Path) -> Path:
        # Relativas a ai_module/, no al directorio desde el que se lanzó uvicorn.
        return ruta if ruta.is_absolute() else DIR_MODULO / ruta

    @property
    def ruta_modelo_dinamico(self) -> Path:
        return self.ruta_modelo_tcn if self.modelo_dinamico == "tcn" else self.ruta_modelo_exportado

    @property
    def ruta_onnx_dinamico(self) -> Path:
        return Path(ruta_onnx(str(self.ruta_modelo_dinamico)))

    @property
    def ruta_meta_dinamico(self) -> Path:
        return Path(ruta_meta(str(self.ruta_modelo_dinamico)))

    @model_validator(mode="after")
    def _sin_variables_renombradas(self) -> Self:
        # RUTA_MODELO_LSTM pasó a RUTA_MODELO_EXPORTADO: si sigue definida, se
        # ignoraría en silencio y el servidor cargaría otro archivo.
        if os.environ.get("RUTA_MODELO_LSTM"):
            raise ValueError("RUTA_MODELO_LSTM se renombró a RUTA_MODELO_EXPORTADO")
        return self

    @model_validator(mode="after")
    def _archivos_existen(self) -> Self:
        # Solo el dinámico elegido: sin dinamico.pt se puede arrancar con tcn.
        variable_dinamico = ("RUTA_MODELO_TCN" if self.modelo_dinamico == "tcn"
                             else "RUTA_MODELO_EXPORTADO")
        if self.motor_inferencia == "onnx":
            # El .onnx y el meta van junto al .pt, que con este motor no hace falta.
            requeridos = [(variable_dinamico, self.ruta_onnx_dinamico),
                          (variable_dinamico, self.ruta_meta_dinamico)]
        else:
            requeridos = [(variable_dinamico, self.ruta_modelo_dinamico)]
        for variable, ruta in [("RUTA_MODELO_ESTATICO", self.ruta_modelo_estatico), *requeridos]:
            if not ruta.is_file():
                raise ValueError(f"{variable}: no existe el archivo {ruta}")
        return self

    @model_validator(mode="after")
    def _paquete_del_motor_instalado(self) -> Self:
        paquete = {"torch": "torch", "onnx": "onnxruntime"}[self.motor_inferencia]
        if importlib.util.find_spec(paquete) is None:
            raise ValueError(f"MOTOR_INFERENCIA={self.motor_inferencia}: falta instalar el "
                             f"paquete {paquete}")
        return self

    @model_validator(mode="after")
    def _limites_coherentes(self) -> Self:
        if self.max_bytes_cuadro > self.max_bytes_cuerpo_frames:
            raise ValueError("MAX_BYTES_CUADRO no puede superar MAX_BYTES_CUERPO_FRAMES")
        if self.max_bytes_video >= self.max_bytes_cuerpo_video:
            raise ValueError("MAX_BYTES_VIDEO debe ser menor que MAX_BYTES_CUERPO_VIDEO "
                             "(el cuerpo lleva además el JSON que lo envuelve)")
        return self


_MENSAJES = {
    "literal_error": "debe ser uno de {esperado} (llegó {valor!r})",
    "greater_than": "debe ser mayor que 0 (llegó {valor!r})",
    "greater_than_equal": "debe ser mayor o igual que {ge} (llegó {valor!r})",
    "less_than_equal": "debe ser menor o igual que {le} (llegó {valor!r})",
    "int_parsing": "debe ser un número entero (llegó {valor!r})",
    "bool_parsing": "debe ser 1/0 o true/false (llegó {valor!r})",
}


def _describir(error: ValidationError) -> str:
    lineas = []
    for detalle in error.errors():
        campo = ".".join(str(parte) for parte in detalle["loc"]).upper()
        plantilla = _MENSAJES.get(detalle["type"])
        if plantilla:
            contexto = detalle.get("ctx", {})
            mensaje = plantilla.format(valor=detalle.get("input"),
                                       esperado=str(contexto.get("expected", "")).replace(" or ", " o "),
                                       ge=contexto.get("ge"), le=contexto.get("le"))
        else:
            mensaje = str(detalle["msg"]).removeprefix("Value error, ")
        lineas.append(f"  - {campo}: {mensaje}" if campo else f"  - {mensaje}")
    return "\n".join(lineas)


def cargar_ajustes(**valores) -> Ajustes:
    """
    Lee los ajustes del entorno (los `valores` explícitos tienen prioridad).
    Lanza AjustesInvalidos con un mensaje en español si algo no es válido.
    """
    try:
        return Ajustes(**valores)
    except ValidationError as error:
        raise AjustesInvalidos(
            "Configuración del servidor de IA inválida; el servidor no arranca:\n"
            + _describir(error)
        ) from None
