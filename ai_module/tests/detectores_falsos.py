"""Dobles de detectores y de fuentes de detectores para las pruebas, sin MediaPipe."""

import threading
from contextlib import AbstractContextManager
from typing import NoReturn

from preprocessing.detectores import DetectoresFrescos, DetectorHolistic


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


class FuenteFalsa:
    """Una fuente que presta detectores falsos y anota cuántas veces se prestó y se cerró."""

    def __init__(self) -> None:
        self.fabrica = FabricaFalsa()
        self.cierres = 0
        self._frescos = DetectoresFrescos(self.fabrica)

    @property
    def prestamos(self) -> int:
        return len(self.fabrica.creados)

    def prestar(self) -> AbstractContextManager[DetectorHolistic]:
        return self._frescos.prestar()

    def cerrar(self) -> None:
        self.cierres += 1
