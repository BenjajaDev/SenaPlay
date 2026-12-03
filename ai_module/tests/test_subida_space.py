"""
Lo que sube despliegue/huggingface/subir_space.py basta para que el servidor
arranque y responda.

`preparar()` arma en una carpeta vacía lo mismo que recibiría el Space; el
servidor se levanta ahí, en un proceso aparte y sin ai_module/ en el path, así
un archivo que falte en la lista (incluidos los imports perezosos de
model.predict, inferencia.modelos y models.factory) rompe esta prueba y no el
próximo despliegue.
"""

import os
import subprocess
import sys
import textwrap
from pathlib import Path

import pytest

from despliegue.huggingface.subir_space import preparar

# Lo que el servidor importa al atender peticiones: si falta alguno, la prueba se
# omite (no se da por buena), igual que en un entorno sin el stack de producción.
for _modulo in ("mediapipe", "sklearn", "fastapi", "httpx", "yaml"):
    pytest.importorskip(_modulo)

# El paquete de cada motor: la combinación se omite si no está instalado.
PAQUETE_DEL_MOTOR = {"torch": "torch", "onnx": "onnxruntime"}

# Arranca el servidor como lo hace el Space (lifespan completo, estático precargado)
# y recorre las rutas que importan módulos de forma perezosa.
_PROGRAMA = textwrap.dedent("""
    import os

    from fastapi.testclient import TestClient

    import server

    assert os.path.dirname(server.__file__) == os.getcwd(), server.__file__
    with TestClient(server.app) as cliente:
        estado = cliente.get("/")
        assert estado.status_code == 200, estado.text
        assert estado.json()["modelo_dinamico_listo"] is True, estado.text
        assert estado.json()["modelo_estatico_listo"] is True, estado.text
        motor = os.environ["MOTOR_INFERENCIA"]
        assert f" con {motor} " in cliente.app.state.modelo_dinamico.describir()
        # Con los ajustes por defecto, la reserva precalienta detectores reales al arrancar.
        assert type(cliente.app.state.fuente_detectores).__name__ == "ReservaPrecalentada"
        secuencia = cliente.post("/clasificar_secuencia",
                                 json={"frames": [[0.0] * 527] * 30, "fps": 30})
        assert secuencia.status_code == 200, secuencia.text
        estatica = cliente.post("/clasificar", json={"landmarks": [[0.5, 0.5, 0.0]] * 21})
        assert estatica.status_code == 200, estatica.text
""")


@pytest.fixture(scope="module")
def space(tmp_path_factory: pytest.TempPathFactory) -> Path:
    destino = tmp_path_factory.mktemp("space")
    preparar(str(destino))
    return destino


@pytest.mark.lento
@pytest.mark.parametrize("motor", sorted(PAQUETE_DEL_MOTOR))
@pytest.mark.parametrize("modelo", ["tcn", "exportado"])
def test_el_space_arranca_y_responde_solo_con_lo_que_se_sube(space: Path, modelo: str, motor: str):
    pytest.importorskip(PAQUETE_DEL_MOTOR[motor])
    # Sin RESERVA_DETECTORES (conftest lo deja en 0): el Space corre con la reserva por defecto.
    entorno = {clave: valor for clave, valor in os.environ.items()
               if clave not in ("PYTHONPATH", "RESERVA_DETECTORES")}
    entorno.update(MODELO_DINAMICO=modelo, MOTOR_INFERENCIA=motor, PRECARGAR_MODELOS="1")
    resultado = subprocess.run([sys.executable, "-c", _PROGRAMA], cwd=space, env=entorno,
                               capture_output=True, text=True, timeout=300)
    assert resultado.returncode == 0, resultado.stderr[-3000:]


def test_el_space_no_lleva_entrenamiento_ni_pruebas(space: Path):
    subidos = {p.relative_to(space).parts[0] for p in space.rglob("*.py")}
    assert not subidos & {"training", "tests", "despliegue", "data"}
