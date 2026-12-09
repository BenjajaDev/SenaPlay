import os
import sys

import numpy as np
import pytest

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

# El servidor precalienta detectores de MediaPipe al arrancar (RESERVA_DETECTORES, 2 por
# defecto). Las pruebas que levantan la app con detección simulada no deben crear
# detectores reales en segundo plano; las de la reserva piden su tamaño explícitamente.
os.environ.setdefault("RESERVA_DETECTORES", "0")


@pytest.fixture(scope="session")
def dataset_sintetico(tmp_path_factory):
    """3 clases × 8 signers de secuencias crudas sintéticas, con manifiesto."""
    from tests.sintetico import generar

    salida = tmp_path_factory.mktemp("sintetico")
    datos = generar(str(salida), n_clases=3, n_signers=8, semilla=0)
    return {"dir": str(salida), **datos}


@pytest.fixture
def rng():
    return np.random.default_rng(0)
