"""
/clasificar_frames y /clasificar_video de extremo a extremo con MediaPipe real,
en los dos modos. Las imágenes y el video son sintéticos (ruido, colores
planos, degradados): no hay manos, así que la respuesta esperada es sin_mano.
"""

import base64

import cv2
import numpy as np
import pytest
from fastapi.testclient import TestClient

import server
from inferencia import entrada
from inferencia.ajustes import cargar_ajustes
from preprocessing import extraction
from preprocessing.detectores import ReservaPrecalentada
from tests.test_server import CLAVES_DINAMICA, mp4_b64

pytestmark = pytest.mark.mediapipe


@pytest.fixture(scope="module", params=["tcn", "exportado"])
def cliente(request):
    with TestClient(server.crear_app(cargar_ajustes(modelo_dinamico=request.param))) as c:
        yield c


def _cuadros_sinteticos(cantidad: int) -> list[str]:
    rng = np.random.default_rng(0)
    cuadros = []
    for i in range(cantidad):
        if i % 3 == 0:
            imagen = rng.integers(0, 255, (360, 480, 3), dtype=np.uint8)
        elif i % 3 == 1:
            imagen = np.full((360, 480, 3), (i * 20) % 255, np.uint8)
        else:
            imagen = np.tile(np.linspace(0, 255, 480, dtype=np.uint8), (360, 1))[..., None].repeat(3, 2)
        ok, jpeg = cv2.imencode(".jpg", imagen, [cv2.IMWRITE_JPEG_QUALITY, 70])
        cuadros.append("data:image/jpeg;base64," + base64.b64encode(jpeg.tobytes()).decode())
    return cuadros


def test_frames_con_mediapipe_real(cliente):
    r = cliente.post("/clasificar_frames", json={"frames": _cuadros_sinteticos(20), "fps": 15})
    assert r.status_code == 200
    cuerpo = r.json()
    assert set(cuerpo) == CLAVES_DINAMICA
    assert cuerpo["frames_procesados"] == 20
    assert cuerpo["ratio_con_mano"] == 0.0 and cuerpo["motivo"] == "sin_mano"


def test_video_con_mediapipe_real(cliente, tmp_path):
    r = cliente.post("/clasificar_video", json={"video_base64": mp4_b64(tmp_path, 30),
                                                "mime": "video/mp4"})
    assert r.status_code == 200
    cuerpo = r.json()
    assert cuerpo["frames_procesados"] == 30 and cuerpo["motivo"] == "sin_mano"


def test_la_reserva_precalentada_da_la_misma_secuencia_que_detectores_frescos(tmp_path):
    cfg = {"fps_muestreo": 15, "confianza_deteccion": 0.5, "confianza_landmarks": 0.5}
    cuadros = entrada.decodificar_cuadros(
        entrada.validar_cuadros(_cuadros_sinteticos(12), 120, 256 * 1024))
    video = tmp_path / "v.mp4"
    video.write_bytes(base64.b64decode(mp4_b64(tmp_path, 12, fps=15)))

    esperada = extraction.extraer_cuadros(cuadros, 15.0, cfg)
    esperada_video = extraction.extraer_video(str(video), cfg, con_dispositivo=False)
    reserva = ReservaPrecalentada(lambda: extraction.crear_detector(cfg), tamano=2)
    try:
        for _ in range(3):   # los dos precalentados y uno repuesto o creado en el acto
            obtenida = extraction.extraer_cuadros(cuadros, 15.0, cfg, fuente=reserva)
            obtenida_video = extraction.extraer_video(str(video), cfg, con_dispositivo=False,
                                                      fuente=reserva)
            for a, b in ((obtenida, esperada), (obtenida_video, esperada_video)):
                for campo in ("manos", "presencia_manos", "pose", "presencia_pose", "cara",
                              "presencia_cara"):
                    np.testing.assert_array_equal(getattr(a, campo), getattr(b, campo))
    finally:
        reserva.cerrar()


def test_el_servidor_con_reserva_atiende_y_se_apaga_limpio(tmp_path):
    with TestClient(server.crear_app(cargar_ajustes(reserva_detectores=2))) as c:
        for _ in range(3):
            r = c.post("/clasificar_frames", json={"frames": _cuadros_sinteticos(10), "fps": 15})
            assert r.status_code == 200 and r.json()["motivo"] == "sin_mano"
        r = c.post("/clasificar_video", json={"video_base64": mp4_b64(tmp_path, 10),
                                              "mime": "video/mp4"})
        assert r.status_code == 200 and r.json()["frames_procesados"] == 10
