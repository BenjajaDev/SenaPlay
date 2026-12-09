"""
POST /clasificar_landmarks: validación defensiva, paridad con el camino directo y
con /clasificar_frames, y el anuncio de capacidad en GET /.
"""

import base64
import hashlib
import json
import os

import numpy as np
import pytest
from fastapi.testclient import TestClient

import server
from inferencia import clasificar
from inferencia.ajustes import cargar_ajustes
from inferencia.landmarks import PerfilLandmarks, SolicitudLandmarks, a_secuencia_cruda
from tests.landmarks_cliente import codificar, payload_desde_frames
from tests.sintetico import secuencia_sintetica
from tests.test_server import _jpeg_b64, deteccion_desde

FIXTURE = os.path.join(os.path.dirname(__file__), "fixtures", "landmarks_payload.json")


@pytest.fixture(scope="module", params=["tcn", "exportado"])
def cliente(request):
    with TestClient(server.crear_app(cargar_ajustes(modelo_dinamico=request.param))) as c:
        yield c


@pytest.fixture
def perfil(cliente):
    return PerfilLandmarks.desde_spec(cliente.app.state.modelo_dinamico.spec)


def _secuencia(semilla: int):
    return secuencia_sintetica(semilla % 6, semilla % 5, np.random.default_rng(semilla))


# ── Anuncio de capacidad ──────────────────────────────────────────────────────

def test_el_estado_anuncia_los_landmarks(cliente, perfil):
    anuncio = cliente.get("/").json()["landmarks"]
    assert anuncio["version"] == 1 and anuncio["spec_id"] == perfil.spec_id
    assert anuncio["pose_indices"] == list(perfil.pose_indices)
    assert anuncio["cara_indices"] == list(perfil.cara_indices)
    assert anuncio["max_cuadros"] == 120
    assert {"confianza_deteccion", "confianza_landmarks"} <= set(anuncio["extraccion"])
    assert set(anuncio["modelo_task"]) == {"ruta", "bytes", "sha256"}


def test_el_perfil_incluye_lo_que_piden_el_modelo_y_las_barreras(cliente, perfil):
    spec = cliente.app.state.modelo_dinamico.spec
    assert set(spec.pose_indices) <= set(perfil.pose_indices)
    assert {11, 12, 15, 16} <= set(perfil.pose_indices)
    assert list(perfil.cara_indices) == spec.cara_indices


def test_se_sirve_el_mismo_task_que_usa_el_servidor(cliente):
    anuncio = cliente.get("/").json()["landmarks"]["modelo_task"]
    r = cliente.get(anuncio["ruta"])
    assert r.status_code == 200 and "max-age" in r.headers["cache-control"]
    assert len(r.content) == anuncio["bytes"]
    assert hashlib.sha256(r.content).hexdigest() == anuncio["sha256"]


# ── Paridad ───────────────────────────────────────────────────────────────────

@pytest.mark.parametrize("semilla", range(6))
def test_paridad_con_el_caso_de_uso_directo(cliente, perfil, semilla):
    cruda = _secuencia(semilla)
    esperado = clasificar.clasificar_cruda(cliente.app.state.modelo_dinamico, cruda)
    r = cliente.post("/clasificar_landmarks", json=codificar(cruda, perfil, fps=cruda.fps_muestreo))
    assert r.status_code == 200, r.text
    assert r.json() == json.loads(esperado.model_dump_json())


def test_paridad_con_clasificar_frames(cliente, perfil, monkeypatch):
    for semilla in range(4):
        cruda = _secuencia(semilla)
        deteccion_desde(monkeypatch, cruda)
        por_jpeg = cliente.post("/clasificar_frames",
                                json={"frames": [_jpeg_b64()] * len(cruda), "fps": 15})
        por_landmarks = cliente.post("/clasificar_landmarks", json=codificar(cruda, perfil, 15))
        assert por_jpeg.status_code == por_landmarks.status_code == 200
        assert por_landmarks.json() == por_jpeg.json()


def test_la_secuencia_reconstruida_calza_con_la_original(perfil):
    cruda = _secuencia(3)
    req = SolicitudLandmarks(**codificar(cruda, perfil, 30))
    rec = a_secuencia_cruda(req, perfil, 120)
    assert len(rec) == len(cruda)
    np.testing.assert_array_equal(rec.manos, cruda.manos)
    np.testing.assert_array_equal(rec.presencia_manos, cruda.presencia_manos)
    np.testing.assert_array_equal(rec.pose[:, list(perfil.pose_indices)],
                                  cruda.pose[:, list(perfil.pose_indices)])
    np.testing.assert_array_equal(rec.cara[:, list(perfil.cara_indices)],
                                  cruda.cara[:, list(perfil.cara_indices)])


def test_lo_ausente_se_rellena_con_ceros_aunque_el_cliente_mande_otra_cosa(perfil):
    cruda = _secuencia(1)
    carga = codificar(cruda, perfil, 15)
    ausente = np.flatnonzero(cruda.presencia_manos[:, 0] == 0)
    assert len(ausente), "la secuencia sintética no tiene mano izquierda"
    manos = np.frombuffer(base64.b64decode(carga["manos"]), "<f4").copy().reshape(len(cruda), 2, 21, 3)
    manos[ausente, 0] = 0.7                       # basura donde la presencia dice 0
    carga["manos"] = base64.b64encode(manos.tobytes()).decode()
    rec = a_secuencia_cruda(SolicitudLandmarks(**carga), perfil, 120)
    assert not rec.manos[ausente, 0].any()


# ── Tamaño ────────────────────────────────────────────────────────────────────

def test_el_payload_pesa_una_fraccion_del_camino_jpeg(perfil):
    cruda = _secuencia(0)
    cuerpo = len(json.dumps(codificar(cruda, perfil, 15)))
    # Un JPEG de 480 px a calidad 0,7 pesa más de 15 KB aun en una escena casi vacía.
    assert cuerpo / len(cruda) < 3000
    assert cuerpo < len(cruda) * 15 * 1024 / 5


# ── Validación ────────────────────────────────────────────────────────────────

def _carga(perfil, semilla=0):
    return codificar(_secuencia(semilla), perfil, 15)


def _flotantes(carga, clave):
    return np.frombuffer(base64.b64decode(carga[clave]), "<f4").copy()


def _poner(carga, clave, arr):
    carga[clave] = base64.b64encode(np.asarray(arr, "<f4").tobytes()).decode()


def _con_nan(c):
    a = _flotantes(c, "manos")
    a[5] = np.nan
    _poner(c, "manos", a)


def _con_inf(c):
    a = _flotantes(c, "pose")
    a[0] = np.inf
    _poner(c, "pose", a)


def _fuera_xy(c):
    a = _flotantes(c, "cara")
    a[0] = 50.0
    _poner(c, "cara", a)


def _fuera_z(c):
    a = _flotantes(c, "cara")
    a[2] = -50.0
    _poner(c, "cara", a)


def _presencia_2(c):
    c["presencia_pose"] = base64.b64encode(bytes([2] * c["n_frames"])).decode()


CASOS_422 = {
    "version": (lambda c: c.update(version=2), "Versión"),
    "spec_id": (lambda c: c.update(spec_id="otro"), "modelo activo"),
    "mas_cuadros_que_el_maximo": (lambda c: c.update(n_frames=121), "el máximo es 120"),
    "n_frames_distinto": (lambda c: c.update(n_frames=c["n_frames"] + 1), "se esperaban"),
    "manos_truncadas": (lambda c: c.update(manos=c["manos"][:-8]), "«manos»"),
    "cara_de_mas": (lambda c: c.update(cara=c["cara"] + "AAAA"), "«cara»"),
    "pose_vacia": (lambda c: c.update(pose=""), "«pose»"),
    "base64_invalido": (lambda c: c.update(manos="!" * len(c["manos"])), "base64"),
    "relleno_roto": (lambda c: c.update(presencia_cara="=" + c["presencia_cara"][1:]), "base64"),
    "nan": (_con_nan, "no finitos"),
    "infinito": (_con_inf, "no finitos"),
    "x_fuera_de_rango": (_fuera_xy, "fuera del rango"),
    "z_fuera_de_rango": (_fuera_z, "fuera del rango"),
    "presencia_no_binaria": (_presencia_2, "0 o 1"),
}


@pytest.mark.parametrize("caso", CASOS_422)
def test_entradas_malas_dan_422_con_mensaje(cliente, perfil, caso):
    carga = _carga(perfil)
    mutar, texto = CASOS_422[caso]
    mutar(carga)
    r = cliente.post("/clasificar_landmarks", json=carga)
    assert r.status_code == 422, r.text
    assert texto in r.json()["detail"], r.json()


@pytest.mark.parametrize("cambio", [
    {"fps": 0}, {"fps": -3}, {"fps": 61}, {"fps": "NaN"}, {"n_frames": 0}, {"n_frames": -1},
    {"version": "x"}, {"extra": 1},
])
def test_campos_fuera_de_esquema_dan_422(cliente, perfil, cambio):
    carga = {**_carga(perfil), **cambio}
    r = cliente.post("/clasificar_landmarks", json=carga)
    assert r.status_code == 422 and "detail" in r.json()


def test_campos_faltantes_dan_422(cliente, perfil):
    carga = _carga(perfil)
    del carga["cara"]
    assert cliente.post("/clasificar_landmarks", json=carga).status_code == 422
    assert cliente.post("/clasificar_landmarks", json={}).status_code == 422


def test_no_acepta_mas_cuadros_que_el_camino_jpeg(perfil):
    vacio = {"izq": None, "der": None, "pose": None, "cara": None}
    with TestClient(server.crear_app(cargar_ajustes())) as c:
        r = c.post("/clasificar_landmarks", json=payload_desde_frames([vacio] * 121, perfil, 15))
        assert r.status_code == 422 and "el máximo es 120" in r.json()["detail"]
        r = c.post("/clasificar_landmarks", json=payload_desde_frames([vacio] * 120, perfil, 15))
        assert r.status_code == 200 and r.json()["motivo"] == "sin_mano"


def test_cuerpo_sobre_el_limite_da_413(perfil):
    ajustes = cargar_ajustes(max_bytes_cuerpo_frames=300 * 1024, max_bytes_cuadro=100 * 1024)
    with TestClient(server.crear_app(ajustes)) as c:
        carga = _carga(perfil)
        carga["cara"] = "A" * (400 * 1024)
        r = c.post("/clasificar_landmarks", json=carga)
        assert r.status_code == 413 and "300 KB" in r.json()["detail"]


def test_sin_manos_ni_pose_responde_el_mismo_rechazo_que_el_camino_jpeg(cliente, perfil):
    vacio = {"izq": None, "der": None, "pose": None, "cara": None}
    r = cliente.post("/clasificar_landmarks", json=payload_desde_frames([vacio] * 20, perfil, 15))
    assert r.status_code == 200
    assert r.json()["motivo"] == "sin_mano" and r.json()["es_seña"] is False


def test_cors_igual_que_las_demas_rutas(cliente):
    r = cliente.options("/clasificar_landmarks", headers={
        "Origin": "https://localhost", "Access-Control-Request-Method": "POST"})
    assert r.status_code == 200 and r.headers["access-control-allow-origin"] == "*"


# ── Contrato con el celular ───────────────────────────────────────────────────

def test_el_fixture_del_contrato_coincide_con_el_codificador_de_referencia():
    """El mismo fixture lo lee el test de jest de landmarksPayload.js."""
    with open(FIXTURE, encoding="utf-8") as archivo:
        fx = json.load(archivo)
    perfil = PerfilLandmarks(tuple(fx["perfil"]["pose_indices"]), tuple(fx["perfil"]["cara_indices"]))
    assert perfil.spec_id == fx["perfil"]["spec_id"]
    assert payload_desde_frames(fx["frames"], perfil, fx["fps"]) == fx["payload"]
