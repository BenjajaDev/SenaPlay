"""
Fuentes de detectores (preprocessing/detectores.py) y su uso en la extracción.

Los detectores son dobles que registran cuándo se crean, se usan y se cierran:
lo que importa es que cada uno sirva para una sola extracción, con timestamps
desde 0, y que se cierre siempre.
"""

import threading
from pathlib import Path
from typing import NoReturn

import cv2
import numpy as np
import pytest

from preprocessing import extraction
from preprocessing.detectores import DetectoresFrescos, DetectorHolistic, FuenteDetectores


class DetectorFalso:
    """Registra sus timestamps y cuántas veces se cerró; no hace detección real."""

    def __init__(self, numero: int) -> None:
        self.numero = numero
        self.timestamps: list[int] = []
        self.cierres = 0

    def detect(self, imagen: object) -> NoReturn:
        raise NotImplementedError

    def detect_for_video(self, imagen: object, timestamp_ms: int) -> NoReturn:
        raise NotImplementedError

    def close(self) -> None:
        self.cierres += 1


class FabricaFalsa:
    """`crear` para las fuentes: lleva la cuenta de lo que fabricó (seguro entre hilos)."""

    def __init__(self) -> None:
        self.creados: list[DetectorFalso] = []
        self._candado = threading.Lock()

    def __call__(self) -> DetectorHolistic:
        with self._candado:
            detector = DetectorFalso(len(self.creados))
            self.creados.append(detector)
        return detector


@pytest.fixture
def deteccion_falsa(monkeypatch: pytest.MonkeyPatch) -> None:
    """detectar_frame sin MediaPipe: anota el timestamp en el detector y devuelve sin manos."""

    def detectar(detector: DetectorHolistic, imagen_bgr: np.ndarray,
                 timestamp_ms: int | None = None) -> dict:
        assert isinstance(detector, DetectorFalso) and timestamp_ms is not None
        detector.timestamps.append(timestamp_ms)
        return {"mano_izq": None, "mano_der": np.full((21, 3), timestamp_ms, np.float32),
                "pose": None, "cara": None}

    monkeypatch.setattr(extraction, "detectar_frame", detectar)


def _cuadros(cantidad: int) -> list[tuple[int, np.ndarray]]:
    return [(i, np.zeros((4, 4, 3), np.uint8)) for i in range(cantidad)]


def _video(directorio: Path, cuadros: int) -> str:
    ruta = f"{directorio}/falso.mp4"
    escritor = cv2.VideoWriter(ruta, cv2.VideoWriter_fourcc(*"mp4v"), 30.0, (64, 48))
    for i in range(cuadros):
        escritor.write(np.full((48, 64, 3), i, np.uint8))
    escritor.release()
    return ruta


# ── DetectoresFrescos ─────────────────────────────────────────────────────────

def test_frescos_crea_al_prestar_y_cierra_al_salir() -> None:
    fabrica = FabricaFalsa()
    fuente = DetectoresFrescos(fabrica)
    assert fabrica.creados == []
    with fuente.prestar() as detector:
        assert detector is fabrica.creados[0] and fabrica.creados[0].cierres == 0
    assert fabrica.creados[0].cierres == 1


def test_frescos_cierra_tambien_si_hubo_un_error() -> None:
    fabrica = FabricaFalsa()
    with pytest.raises(RuntimeError, match="falla"):
        with DetectoresFrescos(fabrica).prestar():
            raise RuntimeError("falla")
    assert fabrica.creados[0].cierres == 1


def test_frescos_entrega_un_detector_distinto_cada_vez() -> None:
    fabrica = FabricaFalsa()
    fuente = DetectoresFrescos(fabrica)
    with fuente.prestar() as primero:
        pass
    with fuente.prestar() as segundo:
        pass
    assert primero is not segundo
    fuente.cerrar()
    fuente.cerrar()   # no guarda nada: no hace nada, las veces que sea


# ── La extracción con una fuente ──────────────────────────────────────────────

@pytest.mark.usefixtures("deteccion_falsa")
def test_extraer_cuadros_parte_de_cero_en_cada_detector_prestado() -> None:
    fabrica = FabricaFalsa()
    fuente: FuenteDetectores = DetectoresFrescos(fabrica)
    for _ in range(2):
        extraction.extraer_cuadros(_cuadros(4), 15.0, {}, fuente=fuente)
    assert [d.timestamps for d in fabrica.creados] == [[0, 67, 134, 201]] * 2
    assert [d.cierres for d in fabrica.creados] == [1, 1]


@pytest.mark.usefixtures("deteccion_falsa")
def test_extraer_video_parte_de_cero_en_cada_detector_prestado(tmp_path: Path) -> None:
    ruta = _video(tmp_path, 5)
    fabrica = FabricaFalsa()
    fuente = DetectoresFrescos(fabrica)
    for _ in range(2):
        extraction.extraer_video(ruta, {"fps_muestreo": 30}, con_dispositivo=False, fuente=fuente)
    assert [d.timestamps for d in fabrica.creados] == [[0, 33, 66, 99, 132]] * 2
    assert [d.cierres for d in fabrica.creados] == [1, 1]


@pytest.mark.usefixtures("deteccion_falsa")
def test_extraer_cierra_el_detector_si_el_video_pasa_el_tope(tmp_path: Path) -> None:
    fabrica = FabricaFalsa()
    with pytest.raises(extraction.DemasiadosCuadros):
        extraction.extraer_video(_video(tmp_path, 5), {"fps_muestreo": 30}, con_dispositivo=False,
                                 max_cuadros=2, fuente=DetectoresFrescos(fabrica))
    assert fabrica.creados[0].cierres == 1


@pytest.mark.usefixtures("deteccion_falsa")
def test_sin_fuente_la_extraccion_crea_un_detector_nuevo_como_antes(
        monkeypatch: pytest.MonkeyPatch, tmp_path: Path) -> None:
    fabrica = FabricaFalsa()
    pedidos: list[tuple[dict, bool]] = []

    def crear(cfg: dict, modo_video: bool = True) -> DetectorHolistic:
        pedidos.append((cfg, modo_video))
        return fabrica()

    monkeypatch.setattr(extraction, "crear_detector", crear)
    cfg = {"fps_muestreo": 30, "confianza_deteccion": 0.7}
    extraction.extraer_cuadros(_cuadros(3), 15.0, cfg)
    extraction.extraer_video(_video(tmp_path, 3), cfg, con_dispositivo=False)
    assert pedidos == [(cfg, True)] * 2
    assert [d.cierres for d in fabrica.creados] == [1, 1]
