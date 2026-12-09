"""
Caso de uso común de los endpoints dinámicos: de una `SecuenciaCruda` a la
respuesta que consume la app.

/clasificar_frames (JPEG), /clasificar_video y /clasificar_landmarks (extraídos
en el celular) difieren solo en CÓMO obtienen los landmarks crudos; todo lo
posterior (normalización, features, remuestreo, modelo y barreras) vive acá y
se ejecuta una sola vez, para que los tres caminos no puedan divergir.
"""

from __future__ import annotations

from inferencia import barreras
from inferencia.puerto import ModeloDinamico
from inferencia.respuestas import RespuestaDinamica, respuesta_dinamica
from preprocessing.extraction import SecuenciaCruda


def clasificar_cruda(modelo: ModeloDinamico, cruda: SecuenciaCruda) -> RespuestaDinamica:
    """
    Mejor clase + las 2 alternativas siguientes, con las barreras de rechazo
    calculadas sobre los landmarks crudos (inferencia/barreras.py).
    """
    ranking = modelo.ranking(cruda)
    evaluacion = barreras.evaluar(cruda, ranking[0][0], modelo.clase_rechazo)
    return respuesta_dinamica(ranking, evaluacion, len(cruda))
