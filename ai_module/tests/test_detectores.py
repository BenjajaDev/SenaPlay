"""
Fuentes de detectores (preprocessing/detectores.py) y su uso en la extracción.

Los detectores son dobles que registran cuándo se crean, se usan y se cierran:
lo que importa es que cada uno sirva para una sola extracción, con timestamps
desde 0, y que se cierre siempre.
"""

import logging
import threading
import time
from collections.abc import Callable
from pathlib import Path
from typing import NoReturn

import cv2
import numpy as np
import pytest

from preprocessing import extraction
from preprocessing.detectores import (DetectoresFrescos, DetectorHolistic, FuenteDetectores,
                                      ReservaPrecalentada)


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
    """
    `crear` para las fuentes: lleva la cuenta de lo que fabricó (seguro entre hilos).
    `retener` frena las creaciones del hilo de la reserva hasta que se libere, y
    `fallar_en_segundo_plano` hace que ese hilo lance un error; las del hilo que
    pide un detector no se alteran.
    """

    def __init__(self) -> None:
        self.creados: list[DetectorFalso] = []
        self.retener = threading.Event()
        self.retener.set()
        self.empezo_a_crear = threading.Event()
        self.fallar_en_segundo_plano = False
        self._candado = threading.Lock()

    def __call__(self) -> DetectorHolistic:
        if threading.current_thread().name.startswith("detectores"):
            self.empezo_a_crear.set()
            self.retener.wait(timeout=10)
            if self.fallar_en_segundo_plano:
                raise RuntimeError("no se pudo crear")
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


# ── ReservaPrecalentada ───────────────────────────────────────────────────────

def _esperar(condicion: Callable[[], bool], segundos: float = 5.0) -> None:
    limite = time.monotonic() + segundos
    while not condicion():
        assert time.monotonic() < limite, "la condición no se cumplió a tiempo"
        time.sleep(0.005)


def _listos(reserva: ReservaPrecalentada) -> int:
    return reserva._listos.qsize()


def test_reserva_precalienta_en_segundo_plano_y_presta_uno_sin_crear() -> None:
    fabrica = FabricaFalsa()
    reserva = ReservaPrecalentada(fabrica, tamano=3)
    try:
        _esperar(lambda: _listos(reserva) == 3)
        with reserva.prestar() as detector:
            assert detector in fabrica.creados[:3] and len(fabrica.creados) == 3
    finally:
        reserva.cerrar()


def test_reserva_repone_un_detector_despues_de_cada_uso() -> None:
    fabrica = FabricaFalsa()
    reserva = ReservaPrecalentada(fabrica, tamano=2)
    try:
        _esperar(lambda: _listos(reserva) == 2)
        usados = []
        for _ in range(3):
            with reserva.prestar() as detector:
                usados.append(detector)
            _esperar(lambda: _listos(reserva) == 2)
        assert len({id(d) for d in usados}) == 3             # ninguno se presta dos veces
        assert len(fabrica.creados) == 2 + 3                 # uno de reemplazo por uso
        assert [d.cierres for d in fabrica.creados if d in usados] == [1, 1, 1]
    finally:
        reserva.cerrar()


def test_reserva_crea_en_el_acto_si_no_hay_ninguno_listo() -> None:
    fabrica = FabricaFalsa()
    fabrica.retener.clear()                                  # el hilo de la reserva no termina
    reserva = ReservaPrecalentada(fabrica, tamano=1)
    try:
        _esperar(fabrica.empezo_a_crear.is_set)
        with reserva.prestar() as detector:                  # no espera: crea el suyo
            assert detector is fabrica.creados[0]
            assert threading.current_thread().name == "MainThread"
        fabrica.retener.set()
        _esperar(lambda: _listos(reserva) == 1)
        # El uso en el acto no encargó otro reemplazo: ya había uno en curso para el único lugar.
        assert len(fabrica.creados) == 2
    finally:
        reserva.cerrar()


def test_reserva_nunca_presta_el_mismo_detector_a_dos_hilos_y_cierra_todos_una_vez() -> None:
    fabrica = FabricaFalsa()
    reserva = ReservaPrecalentada(fabrica, tamano=2)
    en_uso: set[int] = set()
    prestados: list[int] = []
    candado = threading.Lock()
    errores: list[str] = []
    salida = threading.Barrier(8)

    def pedir() -> None:
        salida.wait()
        for _ in range(5):
            with reserva.prestar() as detector:
                with candado:
                    if id(detector) in en_uso:
                        errores.append("detector prestado a dos hilos")
                    en_uso.add(id(detector))
                    prestados.append(id(detector))
                time.sleep(0.002)
                with candado:
                    en_uso.discard(id(detector))

    hilos = [threading.Thread(target=pedir) for _ in range(8)]
    for hilo in hilos:
        hilo.start()
    for hilo in hilos:
        hilo.join(timeout=30)
    reserva.cerrar()

    assert errores == []
    assert len(prestados) == 40 and len(set(prestados)) == 40    # cada uno sirve para una sola vez
    assert [d.cierres for d in fabrica.creados] == [1] * len(fabrica.creados)


def test_reserva_cierra_el_detector_prestado_aunque_haya_un_error() -> None:
    fabrica = FabricaFalsa()
    reserva = ReservaPrecalentada(fabrica, tamano=1)
    try:
        _esperar(lambda: _listos(reserva) == 1)
        with pytest.raises(RuntimeError, match="falla"):
            with reserva.prestar():
                raise RuntimeError("falla")
        assert fabrica.creados[0].cierres == 1
        _esperar(lambda: _listos(reserva) == 1)              # y se repuso
        assert len(fabrica.creados) == 2
    finally:
        reserva.cerrar()


def test_cerrar_cierra_los_guardados_y_se_puede_repetir() -> None:
    fabrica = FabricaFalsa()
    reserva = ReservaPrecalentada(fabrica, tamano=2)
    _esperar(lambda: _listos(reserva) == 2)
    reserva.cerrar()
    reserva.cerrar()
    assert [d.cierres for d in fabrica.creados] == [1, 1]
    assert _listos(reserva) == 0


def test_despues_de_cerrar_prestar_crea_en_el_acto_y_no_repone() -> None:
    fabrica = FabricaFalsa()
    reserva = ReservaPrecalentada(fabrica, tamano=1)
    _esperar(lambda: _listos(reserva) == 1)
    reserva.cerrar()
    with reserva.prestar() as detector:
        assert detector is fabrica.creados[1]
    assert [d.cierres for d in fabrica.creados] == [1, 1]
    assert _listos(reserva) == 0 and len(fabrica.creados) == 2


def test_un_reemplazo_que_termina_despues_de_cerrar_se_cierra_en_vez_de_guardarse() -> None:
    fabrica = FabricaFalsa()
    fabrica.retener.clear()
    reserva = ReservaPrecalentada(fabrica, tamano=1)
    _esperar(fabrica.empezo_a_crear.is_set)
    cierre = threading.Thread(target=reserva.cerrar)
    cierre.start()
    _esperar(lambda: reserva._cerrada)                       # cerrar ya marcó la reserva
    fabrica.retener.set()                                    # el reemplazo termina recién ahora
    cierre.join(timeout=10)
    assert not cierre.is_alive()
    assert len(fabrica.creados) == 1 and fabrica.creados[0].cierres == 1
    assert _listos(reserva) == 0


def test_un_error_al_precalentar_se_registra_y_prestar_sigue_funcionando(
        caplog: pytest.LogCaptureFixture) -> None:
    fabrica = FabricaFalsa()
    fabrica.fallar_en_segundo_plano = True
    with caplog.at_level(logging.WARNING, logger="senaplay.ia.detectores"):
        reserva = ReservaPrecalentada(fabrica, tamano=2)
        _esperar(lambda: len([r for r in caplog.records if r.exc_info]) == 2)
    try:
        assert _listos(reserva) == 0 and fabrica.creados == []
        with reserva.prestar() as detector:                  # cae a crear en el acto
            assert detector is fabrica.creados[0]
        assert fabrica.creados[0].cierres == 1
        # La reserva sigue viva: con la creación arreglada, el uso siguiente la rellena.
        fabrica.fallar_en_segundo_plano = False
        with reserva.prestar():
            pass
        _esperar(lambda: _listos(reserva) == 2)
    finally:
        reserva.cerrar()
    assert [r.levelno for r in caplog.records] == [logging.WARNING] * 2


def test_reserva_exige_al_menos_un_lugar() -> None:
    with pytest.raises(ValueError, match="al menos 1"):
        ReservaPrecalentada(FabricaFalsa(), tamano=0)


@pytest.mark.usefixtures("deteccion_falsa")
def test_extraer_con_la_reserva_parte_de_cero_y_da_lo_mismo_que_con_detectores_frescos(
        tmp_path: Path) -> None:
    ruta = _video(tmp_path, 6)
    cfg = {"fps_muestreo": 30}
    frescos = extraction.extraer_video(ruta, cfg, con_dispositivo=False,
                                       fuente=DetectoresFrescos(FabricaFalsa()))
    fabrica = FabricaFalsa()
    reserva = ReservaPrecalentada(fabrica, tamano=2)
    try:
        _esperar(lambda: _listos(reserva) == 2)
        for _ in range(3):                                   # los dos precalentados y uno en el acto
            de_reserva = extraction.extraer_video(ruta, cfg, con_dispositivo=False, fuente=reserva)
            np.testing.assert_array_equal(de_reserva.manos, frescos.manos)
            np.testing.assert_array_equal(de_reserva.presencia_manos, frescos.presencia_manos)
            assert de_reserva.info == frescos.info
        cuadros = extraction.extraer_cuadros(_cuadros(4), 15.0, cfg, fuente=reserva)
        assert len(cuadros) == 4
    finally:
        reserva.cerrar()
    usados = [d.timestamps for d in fabrica.creados if d.timestamps]
    assert sorted(usados) == sorted([[0, 33, 66, 99, 132, 165]] * 3 + [[0, 67, 134, 201]])
