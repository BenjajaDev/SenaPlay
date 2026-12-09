"""
Contrato de server.py con los modelos reales, en los dos modos
(MODELO_DINAMICO=tcn y =exportado). La detección de MediaPipe se reemplaza por
secuencias sintéticas; las pruebas con MediaPipe real están en
test_server_mediapipe.py.
"""

import base64
import logging

import numpy as np
import pytest
import torch
from fastapi.testclient import TestClient

import server
from inferencia.ajustes import cargar_ajustes
from model.predict import ModeloInvalido
from models import checkpoint
from models.factory import construir_modelo
from preprocessing.normalization import a_matriz_base, normalizar
from preprocessing.spec import FeatureSpec
from tests.detectores_falsos import FuenteFalsa
from tests.sintetico import secuencia_sintetica

CLAVES_ESTADO = {"app", "modelo_estatico_listo", "modelo_dinamico_listo", "total_señas",
                 "modelo_dinamico", "clases_dinamicas", "barreras_activas", "landmarks"}
CLAVES_DINAMICA = {"seña", "confianza", "es_seña", "motivo", "alternativas",
                   "movimiento_muñeca", "frames_procesados", "ratio_con_mano"}
MOTIVOS = {None, "sin_mano", "poco_movimiento", "modelo_sin_seña"}


@pytest.fixture(scope="module", params=["tcn", "exportado"])
def modo(request):
    return request.param


@pytest.fixture(scope="module")
def cliente(modo):
    with TestClient(server.crear_app(cargar_ajustes(modelo_dinamico=modo))) as c:
        yield c


def _vectores_v1(semilla: int) -> list[list[float]]:
    seq = secuencia_sintetica(semilla % 6, semilla % 5, np.random.default_rng(semilla))
    return a_matriz_base(normalizar(seq, FeatureSpec.v1())).tolist()   # (N, 527)


def test_estado(cliente, modo):
    r = cliente.get("/").json()
    assert set(r) == CLAVES_ESTADO
    assert r["modelo_dinamico_listo"] is True and r["modelo_dinamico"] == modo
    assert "ninguna" in r["clases_dinamicas"]
    assert r["barreras_activas"] == {"sin_mano": True, "poco_movimiento": True,
                                     "modelo_sin_seña": True}


def test_clasificar_secuencia_mantiene_el_contrato(cliente):
    r = cliente.post("/clasificar_secuencia", json={"frames": _vectores_v1(0), "fps": 30})
    assert r.status_code == 200
    cuerpo = r.json()
    assert set(cuerpo) == {"seña", "confianza"}
    assert isinstance(cuerpo["seña"], str) and 0 <= cuerpo["confianza"] <= 1
    assert cuerpo["confianza"] == round(cuerpo["confianza"], 4)


@pytest.mark.parametrize("frames", [[[0.0] * 10] * 5, [], [[0.0] * 527, [0.0] * 526]],
                         ids=["ancho", "vacia", "filas_desiguales"])
def test_clasificar_secuencia_forma_invalida_da_422(cliente, frames):
    r = cliente.post("/clasificar_secuencia", json={"frames": frames})
    assert r.status_code == 422
    assert isinstance(r.json()["detail"], str)


def mp4_b64(directorio, cuadros: int, fps: float = 30.0) -> str:
    """MP4 sintético (gris, sin personas) codificado en base64."""
    import cv2

    ruta = str(directorio / f"sintetico_{cuadros}_{fps:g}.mp4")
    escritor = cv2.VideoWriter(ruta, cv2.VideoWriter_fourcc(*"mp4v"), fps, (64, 48))
    for i in range(cuadros):
        escritor.write(np.full((48, 64, 3), (i * 7) % 255, np.uint8))
    escritor.release()
    with open(ruta, "rb") as f:
        return base64.b64encode(f.read()).decode()


@pytest.fixture
def sin_ffprobe(monkeypatch):
    """Falla si el servidor intenta ejecutar ffprobe sobre el video del cliente."""
    import preprocessing.extraction as extraction

    def _prohibido(_ruta):
        raise AssertionError("el servidor no debe ejecutar ffprobe")

    monkeypatch.setattr(extraction, "_dispositivo_ffprobe", _prohibido)


def test_clasificar_video_mantiene_el_contrato(cliente, modo, monkeypatch, tmp_path, sin_ffprobe):
    from inferencia.barreras import ratio_con_mano

    for semilla in range(4):
        seq = secuencia_sintetica(semilla % 6, semilla % 5, np.random.default_rng(semilla))
        deteccion_desde(monkeypatch, seq)
        video = mp4_b64(tmp_path, len(seq))
        r = cliente.post("/clasificar_video", json={"video_base64": video, "mime": "video/mp4"})
        assert r.status_code == 200, r.text
        cuerpo = r.json()
        assert set(cuerpo) == CLAVES_DINAMICA
        assert cuerpo["motivo"] in MOTIVOS and cuerpo["es_seña"] == (cuerpo["motivo"] is None)
        assert len(cuerpo["alternativas"]) == 2
        assert all(set(a) == {"seña", "confianza"} for a in cuerpo["alternativas"])
        assert cuerpo["frames_procesados"] == len(seq)
        assert cuerpo["ratio_con_mano"] == ratio_con_mano(seq)
        

def test_video_sobre_el_tope_de_cuadros_da_413(monkeypatch, tmp_path, sin_ffprobe):
    seq = secuencia_sintetica(0, 0, np.random.default_rng(0))
    timestamps = deteccion_desde(monkeypatch, seq)
    video = mp4_b64(tmp_path, 20)
    with TestClient(server.crear_app(cargar_ajustes(max_cuadros_video=10))) as c:
        r = c.post("/clasificar_video", json={"video_base64": video, "mime": "video/mp4"})
        assert r.status_code == 413
        assert r.json() == {"detail": "El video tiene más de 10 cuadros; el máximo es 10"}
        assert len(timestamps) == 10            # se cortó: MediaPipe no vio el resto
        timestamps.clear()
        r = c.post("/clasificar_video", json={"video_base64": mp4_b64(tmp_path, 10), "mime": "video/mp4"})
        assert r.status_code == 200 and r.json()["frames_procesados"] == 10


def test_video_a_60_fps_se_submuestrea(cliente, monkeypatch, tmp_path, sin_ffprobe):
    seq = secuencia_sintetica(1, 1, np.random.default_rng(1))
    deteccion_desde(monkeypatch, seq)
    r = cliente.post("/clasificar_video", json={"video_base64": mp4_b64(tmp_path, 40, fps=60),
                                                "mime": "video/mp4"})
    assert r.status_code == 200 and r.json()["frames_procesados"] == 20   # paso 2


def _jpeg_b64() -> str:
    import cv2

    ok, jpeg = cv2.imencode(".jpg", np.full((24, 24, 3), 100, np.uint8))
    return "data:image/jpeg;base64," + base64.b64encode(jpeg.tobytes()).decode()


def deteccion_desde(monkeypatch, cruda):
    """
    Reemplaza MediaPipe: la llamada i a detectar_frame devuelve el cuadro i de
    `cruda` (en el formato de extraction.detectar_frame). Devuelve la lista de
    timestamps con que se llamó.
    """
    import preprocessing.extraction as extraction

    timestamps = []

    class _Detector:
        def close(self):
            pass

    def detectar(_detector, _imagen, timestamp_ms=None):
        t = len(timestamps)
        timestamps.append(timestamp_ms)
        return {
            "mano_izq": cruda.manos[t, 0] if cruda.presencia_manos[t, 0] > 0.5 else None,
            "mano_der": cruda.manos[t, 1] if cruda.presencia_manos[t, 1] > 0.5 else None,
            "pose": cruda.pose[t] if cruda.presencia_pose[t] > 0.5 else None,
            "cara": cruda.cara[t] if cruda.presencia_cara[t] > 0.5 else None,
        }

    monkeypatch.setattr(extraction, "crear_detector", lambda cfg, modo_video=True: _Detector())
    monkeypatch.setattr(extraction, "detectar_frame", detectar)
    return timestamps


def test_clasificar_frames_mantiene_el_contrato(cliente, modo, monkeypatch):
    for semilla in range(6):
        cruda = secuencia_sintetica(semilla % 6, semilla % 5, np.random.default_rng(semilla))
        timestamps = deteccion_desde(monkeypatch, cruda)
        r = cliente.post("/clasificar_frames", json={"frames": [_jpeg_b64()] * len(cruda), "fps": 15})
        assert r.status_code == 200
        cuerpo = r.json()
        assert set(cuerpo) == CLAVES_DINAMICA
        assert cuerpo["motivo"] in MOTIVOS and cuerpo["es_seña"] == (cuerpo["motivo"] is None)
        assert len(cuerpo["alternativas"]) == 2
        assert cuerpo["frames_procesados"] == len(cruda)
        assert cuerpo["seña"] in cliente.app.state.modelo_dinamico.clases
        assert timestamps == [i * 67 for i in range(len(cruda))]   # round(1000 / 15)
        

def test_clasificar_frames_aplica_las_barreras(cliente, monkeypatch):
    cruda = secuencia_sintetica(0, 0, np.random.default_rng(0))
    cruda.presencia_manos[: int(len(cruda) * 0.8)] = 0.0       # casi sin mano
    deteccion_desde(monkeypatch, cruda)
    r = cliente.post("/clasificar_frames", json={"frames": [_jpeg_b64()] * len(cruda)})
    assert r.json()["motivo"] == "sin_mano" and r.json()["es_seña"] is False

    quieta = secuencia_sintetica(0, 0, np.random.default_rng(0))
    quieta.pose[:] = quieta.pose[0]                             # muñecas sin moverse
    deteccion_desde(monkeypatch, quieta)
    r = cliente.post("/clasificar_frames", json={"frames": [_jpeg_b64()] * len(quieta)})
    assert r.json()["motivo"] == "poco_movimiento"


@pytest.fixture
def fuente_falsa(monkeypatch):
    """Reemplaza la fábrica de fuentes del servidor; guarda con qué se la pidió."""
    import preprocessing.extraction as extraction

    fuente = FuenteFalsa()
    pedidos = []

    def crear(cfg_extraccion, reserva):
        pedidos.append((dict(cfg_extraccion), reserva))
        return fuente

    monkeypatch.setattr(extraction, "crear_fuente_detectores", crear)
    fuente.pedidos = pedidos
    return fuente


def test_la_fuente_de_detectores_se_crea_al_arrancar_y_se_cierra_al_apagar(fuente_falsa):
    with TestClient(server.crear_app(cargar_ajustes(reserva_detectores=3))) as c:
        modelo = c.app.state.modelo_dinamico
        assert fuente_falsa.pedidos == [(dict(modelo.cfg_extraccion), 3)]
        assert c.app.state.fuente_detectores is fuente_falsa
        assert fuente_falsa.cierres == 0
    assert fuente_falsa.cierres == 1


def test_la_fuente_se_cierra_aunque_el_servidor_falle_mientras_corre(fuente_falsa):
    with pytest.raises(RuntimeError, match="falla"):
        with TestClient(server.crear_app(cargar_ajustes())):
            raise RuntimeError("falla")
    assert fuente_falsa.cierres == 1


def test_las_rutas_dinamicas_toman_el_detector_de_la_fuente(fuente_falsa, monkeypatch, tmp_path, sin_ffprobe):
    import preprocessing.extraction as extraction

    timestamps = []
    monkeypatch.setattr(extraction, "detectar_frame", lambda d, i, timestamp_ms=None: (
        timestamps.append(timestamp_ms), {"mano_izq": None, "mano_der": None, "pose": None, "cara": None})[1])
    with TestClient(server.crear_app(cargar_ajustes())) as c:
        r = c.post("/clasificar_frames", json={"frames": [_jpeg_b64()] * 3, "fps": 15})
        assert r.status_code == 200 and fuente_falsa.prestamos == 1
        assert timestamps == [0, 67, 134]
        timestamps.clear()
        r = c.post("/clasificar_video", json={"video_base64": mp4_b64(tmp_path, 4), "mime": "video/mp4"})
        assert r.status_code == 200 and fuente_falsa.prestamos == 2
        assert timestamps == [0, 33, 66, 99]
    # Cada petición usó un detector propio, cerrado al terminar.
    assert [d.cierres for d in fuente_falsa.fabrica.creados] == [1, 1]


def test_sin_arrancar_no_hay_modelo_dinamico():
    # Sin lifespan (TestClient fuera de `with`) no hay modelos cargados: 503.
    r = TestClient(server.crear_app()).post("/clasificar_secuencia", json={"frames": [[0.0] * 527]})
    assert r.status_code == 503


def test_no_arranca_si_el_archivo_no_es_el_modelo_configurado():
    ajustes = cargar_ajustes()
    cruzados = cargar_ajustes(modelo_dinamico="tcn", ruta_modelo_tcn=ajustes.ruta_modelo_exportado)
    with pytest.raises(ModeloInvalido):
        with TestClient(server.crear_app(cruzados)):
            pass


def test_modelo_sin_clase_de_rechazo_advierte_al_arrancar(caplog, tmp_path):
    spec = FeatureSpec(velocidad=False, aceleracion=False)
    meta = {"arquitectura": "lstm", "hiperparametros": {"oculto": 8, "capas": 1},
            "clases": ["G", "J"], "T": spec.T, "dim_entrada": spec.dim_entrada,
            "feature_spec_version": spec.version, "preprocesamiento": spec.a_config()}
    ruta = tmp_path / "sin_ninguna.pt"
    checkpoint.guardar(construir_modelo({"arquitectura": "lstm", "oculto": 8, "capas": 1},
                                        spec.dim_entrada, 2), meta, str(ruta))
    ajustes = cargar_ajustes(modelo_dinamico="exportado", ruta_modelo_exportado=ruta)
    with caplog.at_level(logging.WARNING, logger="senaplay.ia"):
        with TestClient(server.crear_app(ajustes)):
            pass
    avisos = [r.getMessage() for r in caplog.records if r.levelno == logging.WARNING]
    assert any("no tiene clase de rechazo" in m and "modelo_sin_seña" in m for m in avisos)


def test_modo_exportado_con_ninguna_no_advierte(caplog):
    with caplog.at_level(logging.WARNING, logger="senaplay.ia"):
        with TestClient(server.crear_app(cargar_ajustes(modelo_dinamico="exportado"))):
            pass
    assert not [r for r in caplog.records if "clase de rechazo" in r.getMessage()]


def test_modo_tcn_no_advierte(caplog):
    with caplog.at_level(logging.WARNING, logger="senaplay.ia"):
        with TestClient(server.crear_app(cargar_ajustes(modelo_dinamico="tcn"))):
            pass
    assert not [r for r in caplog.records if "clase de rechazo" in r.getMessage()]


def test_carga_checkpoint_legado_sin_meta(tmp_path):
    from model.tcn import ModeloTCN

    ruta = str(tmp_path / "dinamico_tcn.pt")
    torch.save({"estado": ModeloTCN(527, 2).state_dict(), "etiquetas": ["a", "ninguna"],
                "longitud_secuencia": 60, "entrada": 527}, ruta)
    with TestClient(server.crear_app(cargar_ajustes(ruta_modelo_tcn=ruta))) as c:
        r = c.post("/clasificar_secuencia", json={"frames": [[0.1] * 527] * 20})
    assert r.status_code == 200 and r.json()["seña"] in ("a", "ninguna")


def test_meta_reconstruye_la_arquitectura(tmp_path):
    spec = FeatureSpec(velocidad=False, aceleracion=False)
    meta = {"arquitectura": "lstm", "hiperparametros": {"oculto": 8, "capas": 1},
            "clases": ["G", "J", "Z"], "T": spec.T, "dim_entrada": spec.dim_entrada,
            "feature_spec_version": spec.version, "preprocesamiento": spec.a_config()}
    modelo = construir_modelo({"arquitectura": "lstm", "oculto": 8, "capas": 1},
                              spec.dim_entrada, 3)
    ruta = str(tmp_path / "m.pt")
    checkpoint.guardar(modelo, meta, ruta)
    recargado, _ = checkpoint.cargar(ruta)
    assert type(recargado).__name__ == "ModeloLSTM"
