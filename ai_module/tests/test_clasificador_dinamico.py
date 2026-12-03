"""
ClasificadorDinamico con un motor falso: softmax, orden ante empates y verificaciones
de los adaptadores, sin torch ni onnxruntime.
"""

import numpy as np
import numpy.typing as npt
import pytest

from model.motores import Entrada, Logits, NombreMotor
from model.predict import CLASE_SIN_SEÑA, ClasificadorDinamico, ModeloExportado, ModeloInvalido, TCNLegado
from models.checkpoint import MetaDinamico
from preprocessing.spec import FeatureSpec

CFG_EXTRACCION = {"fps_muestreo": 30, "confianza_deteccion": 0.5, "confianza_landmarks": 0.5}


class MotorFalso:
    """Devuelve siempre los mismos logits y guarda la última entrada que recibió."""

    nombre: NombreMotor = "onnx"

    def __init__(self, logits: list[float]):
        self._logits = np.asarray(logits, dtype=np.float32)
        self.entrada: Entrada | None = None

    def logits(self, entrada: Entrada) -> Logits:
        self.entrada = entrada
        return self._logits


def _meta(clases: list[str], spec: FeatureSpec, arquitectura: str = "tcn") -> MetaDinamico:
    return {"formato": "prueba", "arquitectura": arquitectura, "hiperparametros": {},
            "clases": clases, "T": spec.T, "dim_entrada": spec.dim_entrada,
            "feature_spec_version": spec.version, "preprocesamiento": spec.a_config()}


def _clasificador(logits: list[float], clases: list[str] | None = None) -> tuple[ClasificadorDinamico,
                                                                                MotorFalso]:
    spec = FeatureSpec.v1(T=10)
    motor = MotorFalso(logits)
    return ClasificadorDinamico(_meta(clases or ["a", "b", "c"], spec), motor), motor


def _vectores() -> npt.NDArray[np.float32]:
    return np.zeros((12, 527), dtype=np.float32)


def test_softmax_calza_con_la_definicion() -> None:
    logits = [1.5, -0.3, 0.2]
    clasificador, _ = _clasificador(logits)
    ranking = clasificador.ranking_vectores_v1(_vectores())
    exp = np.exp(np.array(logits, dtype=np.float64))
    esperado = dict(zip("abc", exp / exp.sum()))
    assert [clase for clase, _ in ranking] == ["a", "c", "b"]
    for clase, probabilidad in ranking:
        assert probabilidad == pytest.approx(esperado[clase], abs=1e-6)
    assert sum(p for _, p in ranking) == pytest.approx(1.0, abs=1e-6)


@pytest.mark.parametrize("logits,ganadora", [([1000.0, 1001.0, 999.0], "b"),
                                             ([-1000.0, -1001.0, -999.0], "c")])
def test_softmax_estable_con_logits_extremos(logits: list[float], ganadora: str) -> None:
    clasificador, _ = _clasificador(logits)
    ranking = clasificador.ranking_vectores_v1(_vectores())
    probabilidades = [p for _, p in ranking]
    assert all(np.isfinite(probabilidades))
    assert sum(probabilidades) == pytest.approx(1.0, abs=1e-6)
    assert ranking[0][0] == ganadora


def test_empate_total_conserva_el_orden_de_las_clases() -> None:
    clasificador, _ = _clasificador([0.7, 0.7, 0.7])
    ranking = clasificador.ranking_vectores_v1(_vectores())
    assert [clase for clase, _ in ranking] == ["a", "b", "c"]
    assert all(p == pytest.approx(1 / 3, abs=1e-6) for _, p in ranking)


def test_empate_en_la_cima_gana_la_clase_de_menor_indice() -> None:
    clasificador, _ = _clasificador([0.0, 2.0, 2.0])
    assert [c for c, _ in clasificador.ranking_vectores_v1(_vectores())] == ["b", "c", "a"]


def test_el_motor_recibe_la_secuencia_t_por_f_en_float32() -> None:
    clasificador, motor = _clasificador([0.0, 1.0, 2.0])
    clasificador.ranking_vectores_v1(_vectores())
    assert motor.entrada is not None
    assert motor.entrada.shape == (10, 527) and motor.entrada.dtype == np.float32


@pytest.mark.parametrize("forma", [(0, 527), (10, 526), (10,)])
def test_vectores_con_forma_invalida(forma: tuple[int, ...]) -> None:
    clasificador, _ = _clasificador([0.0, 1.0, 2.0])
    with pytest.raises(ValueError, match="527"):
        clasificador.ranking_vectores_v1(np.zeros(forma, np.float32))


def test_describir_incluye_el_motor() -> None:
    clasificador, _ = _clasificador([0.0, 1.0, 2.0])
    assert "TCN con onnx" in clasificador.describir()


def test_tcn_legado_exige_arquitectura_features_y_clase_de_rechazo() -> None:
    v1, v2 = FeatureSpec.v1(T=10), FeatureSpec(velocidad=False, aceleracion=False)
    clases = ["a", CLASE_SIN_SEÑA]
    motor = MotorFalso([0.0, 1.0])
    assert TCNLegado(_meta(clases, v1), motor, CFG_EXTRACCION).clase_rechazo == CLASE_SIN_SEÑA
    with pytest.raises(ModeloInvalido, match="arquitectura 'gru'"):
        TCNLegado(_meta(clases, v1, "gru"), motor, CFG_EXTRACCION)
    with pytest.raises(ModeloInvalido, match="features 2.0"):
        TCNLegado(_meta(clases, v2), motor, CFG_EXTRACCION)
    with pytest.raises(ModeloInvalido, match="ninguna"):
        TCNLegado(_meta(["a", "b"], v1), motor, CFG_EXTRACCION)


def test_modelo_exportado_exige_arquitectura_y_features() -> None:
    v1, v2 = FeatureSpec.v1(T=10), FeatureSpec(velocidad=False, aceleracion=False)
    motor = MotorFalso([0.0, 1.0])
    assert ModeloExportado(_meta(["a", "b"], v2, "gru"), motor).clase_rechazo is None
    with pytest.raises(ModeloInvalido, match="arquitectura 'transformer'"):
        ModeloExportado(_meta(["a", "b"], v2, "transformer"), motor)
    with pytest.raises(ModeloInvalido, match="features 1.0"):
        ModeloExportado(_meta(["a", "b"], v1), motor)
