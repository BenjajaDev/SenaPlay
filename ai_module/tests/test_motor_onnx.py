"""
MotorOnnx contra los artefactos reales del repo (`.onnx` exportados desde los `.pt`):
paridad con PyTorch, vigencia de la exportación y rechazo de un `.onnx` que no
corresponde al meta.

Para volver a generar los `.onnx` tras reentrenar:  python -m training.exportar_onnx
"""

import json
import shutil
from dataclasses import dataclass
from pathlib import Path

import numpy as np
import numpy.typing as npt
import pytest

from model.motores import Entrada, MotorInferencia
from models import checkpoint
from models.formato_onnx import FORMATO_ONNX, serializar_clases, sha256_de
from preprocessing.pipeline import Preprocesador
from tests.sintetico import secuencia_sintetica

onnx = pytest.importorskip("onnx")
pytest.importorskip("onnxruntime")
torch = pytest.importorskip("torch")

from model.motores import MotorOnnx, MotorTorch  # noqa: E402
from model.predict import ModeloInvalido, softmax  # noqa: E402

DIR_MODULO = Path(__file__).resolve().parent.parent
TOLERANCIA = 1e-5


@dataclass(frozen=True)
class Artefacto:
    pt: Path
    onnx: Path
    meta: Path


ARTEFACTOS = {
    "exportado": Artefacto(DIR_MODULO / "models_saved" / "dinamico.pt",
                           DIR_MODULO / "models_saved" / "dinamico.onnx",
                           DIR_MODULO / "models_saved" / "dinamico.meta.json"),
    "tcn": Artefacto(DIR_MODULO / "data" / "models" / "dinamico_tcn.pt",
                     DIR_MODULO / "data" / "models" / "dinamico_tcn.onnx",
                     DIR_MODULO / "data" / "models" / "dinamico_tcn.meta.json"),
}


@pytest.fixture(params=sorted(ARTEFACTOS))
def artefacto(request: pytest.FixtureRequest) -> Artefacto:
    return ARTEFACTOS[request.param]


def _entradas(meta: checkpoint.MetaDinamico) -> list[Entrada]:
    """20 secuencias sintéticas por el preprocesador del modelo, más casos extremos."""
    preprocesador = Preprocesador.desde_config(meta["preprocesamiento"])
    rng = np.random.default_rng(2026)
    forma = (meta["T"], meta["dim_entrada"])
    entradas = [preprocesador.desde_cruda(secuencia_sintetica(i % 6, i % 5, rng)) for i in range(20)]
    entradas += [rng.normal(0, 1, forma).astype(np.float32) for _ in range(5)]
    entradas += [np.full(forma, valor, dtype=np.float32) for valor in (0.0, 10.0, -10.0)]
    return entradas


def _comparar(torch_motor: MotorInferencia, onnx_motor: MotorInferencia,
              entradas: list[Entrada]) -> float:
    """Exige paridad de probabilidades, argmax y orden; devuelve la mayor diferencia."""
    mayor = 0.0
    for entrada in entradas:
        p_torch = softmax(torch_motor.logits(entrada))
        p_onnx = softmax(onnx_motor.logits(entrada))
        diferencia = float(np.max(np.abs(p_torch.astype(np.float64) - p_onnx)))
        mayor = max(mayor, diferencia)
        assert diferencia <= TOLERANCIA
        assert int(np.argmax(p_torch)) == int(np.argmax(p_onnx))
        puesto_onnx = _puestos(p_onnx)
        for i, j in _pares_distinguibles(p_torch):
            assert puesto_onnx[i] < puesto_onnx[j], (i, j)
    return mayor


def _puestos(probabilidades: npt.NDArray[np.float32]) -> dict[int, int]:
    orden = sorted(range(len(probabilidades)), key=lambda i: -probabilidades[i])
    return {clase: puesto for puesto, clase in enumerate(orden)}


def _pares_distinguibles(probabilidades: npt.NDArray[np.float32]) -> list[tuple[int, int]]:
    """Pares (i, j) con i por encima de j por más que la tolerancia."""
    n = len(probabilidades)
    return [(i, j) for i in range(n) for j in range(n)
            if probabilidades[i] - probabilidades[j] > TOLERANCIA]


def test_paridad_con_torch(artefacto: Artefacto) -> None:
    motor_torch = MotorTorch(artefacto.pt)
    motor_onnx = MotorOnnx(artefacto.onnx, motor_torch.meta, artefacto.meta, hilos=1)
    mayor = _comparar(motor_torch, motor_onnx, _entradas(motor_torch.meta))
    print(f"{artefacto.onnx.name}: diferencia máxima de probabilidad {mayor:.2e}")


def test_el_onnx_viene_del_pt_y_del_meta_del_repo(artefacto: Artefacto) -> None:
    meta = checkpoint.leer_meta(artefacto.meta)
    propiedades = {p.key: p.value for p in onnx.load(str(artefacto.onnx)).metadata_props}
    assert propiedades == {"formato": FORMATO_ONNX, "sha256_pt": sha256_de(artefacto.pt),
                           "sha256_meta": sha256_de(artefacto.meta),
                           "clases": serializar_clases(meta["clases"])}, (
        "El .onnx no corresponde al .pt o al meta: python -m training.exportar_onnx")


def test_la_entrada_y_la_salida_del_onnx_calzan_con_el_meta(artefacto: Artefacto) -> None:
    meta = checkpoint.leer_meta(artefacto.meta)
    grafo = onnx.load(str(artefacto.onnx)).graph

    def forma(info: onnx.ValueInfoProto) -> list[int]:
        return [d.dim_value for d in info.type.tensor_type.shape.dim]

    assert [(i.name, forma(i)) for i in grafo.input] == [("entrada", [1, meta["T"], meta["dim_entrada"]])]
    assert [(o.name, forma(o)) for o in grafo.output] == [("logits", [1, len(meta["clases"])])]


def test_el_meta_legado_del_repo_es_el_que_calcula_meta_legado() -> None:
    ruta = ARTEFACTOS["tcn"]
    payload = torch.load(ruta.pt, map_location="cpu", weights_only=True)
    assert checkpoint.leer_meta(ruta.meta) == checkpoint.meta_legado(payload)


def test_cargar_con_el_meta_legado_escrito_da_el_mismo_modelo() -> None:
    ruta = ARTEFACTOS["tcn"]
    payload = torch.load(ruta.pt, map_location="cpu", weights_only=True)
    modelo, meta = checkpoint.cargar(str(ruta.pt))
    assert meta == checkpoint.meta_legado(payload)
    for nombre, tensor in payload["estado"].items():
        assert torch.equal(modelo.state_dict()[nombre], tensor)


def _copiar(artefacto: Artefacto, destino: Path) -> Artefacto:
    return Artefacto(pt=artefacto.pt, onnx=Path(shutil.copy2(artefacto.onnx, destino / "m.onnx")),
                     meta=Path(shutil.copy2(artefacto.meta, destino / "m.meta.json")))


def test_rechaza_un_meta_modificado(artefacto: Artefacto, tmp_path: Path) -> None:
    copia = _copiar(artefacto, tmp_path)
    meta = checkpoint.leer_meta(copia.meta)
    contenido = json.loads(copia.meta.read_text(encoding="utf-8"))
    contenido["feature_spec_version"] = "9.9"
    copia.meta.write_text(json.dumps(contenido), encoding="utf-8")
    with pytest.raises(ModeloInvalido, match="exportó con otro"):
        MotorOnnx(copia.onnx, meta, copia.meta, hilos=1)


def test_rechaza_clases_distintas(artefacto: Artefacto, tmp_path: Path) -> None:
    copia = _copiar(artefacto, tmp_path)
    meta = checkpoint.leer_meta(copia.meta)
    meta["clases"] = list(reversed(meta["clases"]))
    with pytest.raises(ModeloInvalido, match="clases"):
        MotorOnnx(copia.onnx, meta, copia.meta, hilos=1)


def test_rechaza_una_entrada_de_otro_tamano(artefacto: Artefacto, tmp_path: Path) -> None:
    copia = _copiar(artefacto, tmp_path)
    meta = checkpoint.leer_meta(copia.meta)
    meta["T"] += 1
    with pytest.raises(ModeloInvalido, match="la entrada es"):
        MotorOnnx(copia.onnx, meta, copia.meta, hilos=1)


def test_rechaza_un_onnx_sin_propiedades(artefacto: Artefacto, tmp_path: Path) -> None:
    copia = _copiar(artefacto, tmp_path)
    modelo = onnx.load(str(copia.onnx))
    del modelo.metadata_props[:]
    onnx.save(modelo, str(copia.onnx))
    with pytest.raises(ModeloInvalido, match="formato None"):
        MotorOnnx(copia.onnx, checkpoint.leer_meta(copia.meta), copia.meta, hilos=1)


def test_onnx_inexistente(artefacto: Artefacto, tmp_path: Path) -> None:
    with pytest.raises(FileNotFoundError):
        MotorOnnx(tmp_path / "no_existe.onnx", checkpoint.leer_meta(artefacto.meta), artefacto.meta, hilos=1)


def test_logits_rechaza_una_secuencia_de_otra_forma(artefacto: Artefacto) -> None:
    meta = checkpoint.leer_meta(artefacto.meta)
    motor = MotorOnnx(artefacto.onnx, meta, artefacto.meta, hilos=1)
    with pytest.raises(ValueError, match="Se esperaba una entrada"):
        motor.logits(np.zeros((meta["T"] + 1, meta["dim_entrada"]), dtype=np.float32))


def test_los_hilos_no_cambian_el_resultado(artefacto: Artefacto) -> None:
    meta = checkpoint.leer_meta(artefacto.meta)
    uno = MotorOnnx(artefacto.onnx, meta, artefacto.meta, hilos=1)
    cuatro = MotorOnnx(artefacto.onnx, meta, artefacto.meta, hilos=4)
    entrada = _entradas(meta)[0]
    np.testing.assert_allclose(uno.logits(entrada), cuatro.logits(entrada), atol=1e-5)


def _aleatorizar_normalizacion(modelo: torch.nn.Module) -> None:
    """Estadísticas de BatchNorm no triviales: con las de fábrica la paridad probaría poco."""
    generador = torch.Generator().manual_seed(3)
    for capa in modelo.modules():
        if isinstance(capa, torch.nn.BatchNorm1d):
            capa.running_mean.copy_(torch.randn(capa.num_features, generator=generador))
            capa.running_var.copy_(torch.rand(capa.num_features, generator=generador) + 0.5)


@pytest.mark.lento
@pytest.mark.parametrize("arquitectura", ["tcn", "gru", "lstm"])
def test_exportar_y_servir_un_modelo_aleatorio(arquitectura: str, tmp_path: Path) -> None:
    from models.factory import construir_modelo
    from preprocessing.spec import FeatureSpec
    from training.exportar_onnx import exportar

    spec = FeatureSpec.v1(T=12)
    hiperparametros: dict[str, object] = (
        {"canales": [8, 8], "proyeccion": 16} if arquitectura == "tcn" else {"oculto": 8, "capas": 2})
    torch.manual_seed(0)
    modelo = construir_modelo({"arquitectura": arquitectura, **hiperparametros}, spec.dim_entrada, 4)
    _aleatorizar_normalizacion(modelo)
    meta: checkpoint.MetaDinamico = {
        "formato": checkpoint.FORMATO, "arquitectura": arquitectura, "hiperparametros": hiperparametros,
        "clases": ["a", "b", "c", "ninguna"], "T": spec.T, "dim_entrada": spec.dim_entrada,
        "feature_spec_version": spec.version, "preprocesamiento": spec.a_config()}
    ruta_pt = tmp_path / "m.pt"
    checkpoint.guardar(modelo, meta, str(ruta_pt))

    ruta_onnx = exportar(ruta_pt)

    motor_torch = MotorTorch(ruta_pt)
    motor_onnx = MotorOnnx(ruta_onnx, motor_torch.meta, Path(checkpoint.ruta_meta(str(ruta_pt))), hilos=1)
    _comparar(motor_torch, motor_onnx, _entradas(motor_torch.meta))


@pytest.mark.parametrize("modelo", ["tcn", "exportado"])
def test_la_fabrica_arma_el_mismo_modelo_con_los_dos_motores(modelo: str) -> None:
    from inferencia.ajustes import cargar_ajustes
    from inferencia.modelos import cargar_modelo_dinamico

    con_torch = cargar_modelo_dinamico(cargar_ajustes(modelo_dinamico=modelo, motor_inferencia="torch"))
    con_onnx = cargar_modelo_dinamico(cargar_ajustes(modelo_dinamico=modelo, motor_inferencia="onnx"))
    assert type(con_onnx) is type(con_torch) and con_onnx.clases == con_torch.clases
    assert "con onnx" in con_onnx.describir() and "con torch" in con_torch.describir()
    rng = np.random.default_rng(5)
    for i in range(10):
        cruda = secuencia_sintetica(i % 6, i % 5, rng)
        esperado, obtenido = con_torch.ranking(cruda), con_onnx.ranking(cruda)
        assert obtenido[0][0] == esperado[0][0]
        diferencias = {clase: abs(p - dict(esperado)[clase]) for clase, p in obtenido}
        assert max(diferencias.values()) <= TOLERANCIA
