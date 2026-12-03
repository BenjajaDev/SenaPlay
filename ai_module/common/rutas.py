"""
Rutas del módulo de IA.

Todas las rutas de los archivos YAML son relativas a `ai_module/`, para que
los comandos funcionen igual sin importar desde dónde se invoquen.
"""

import argparse
import os
from pathlib import Path

DIR_AI = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))  # ai_module/
DIR_CONFIG = os.path.join(DIR_AI, "config")
DIR_RESULTADOS = os.path.join(DIR_AI, "results")
DIR_MODELOS_GUARDADOS = os.path.join(DIR_AI, "models_saved")
DIR_MODELOS_MEDIAPIPE = os.path.join(DIR_AI, "models_mediapipe")


def resolver(ruta: str) -> str:
    """Convierte una ruta relativa a `ai_module/` en absoluta (las absolutas pasan igual)."""
    if os.path.isabs(ruta):
        return ruta
    return os.path.normpath(os.path.join(DIR_AI, ruta))


def relativa(ruta: str) -> str:
    """Expresa una ruta absoluta como relativa a `ai_module/` (con '/' como separador)."""
    return os.path.relpath(os.path.abspath(ruta), DIR_AI).replace(os.sep, "/")


def ruta_pt_dentro_de_ai_module(valor: str) -> Path:
    """
    Tipo de argparse: un checkpoint `.pt` ubicado dentro de `ai_module/`.

    Resuelve `..` y enlaces simbólicos antes de comprobar, para que un argumento de
    la línea de comandos no pueda leer archivos fuera del módulo (path traversal).
    Las rutas relativas se interpretan desde el directorio actual, como siempre.
    """
    ruta = Path(valor).resolve()
    if not ruta.is_relative_to(Path(DIR_AI).resolve()):
        raise argparse.ArgumentTypeError(f"{valor!r} está fuera de ai_module/; "
                                         "solo se aceptan checkpoints dentro del módulo")
    if ruta.suffix != ".pt":
        raise argparse.ArgumentTypeError(f"{valor!r} no es un checkpoint .pt")
    return ruta
