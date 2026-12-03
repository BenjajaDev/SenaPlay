"""
De dónde sale el detector de MediaPipe que usa cada extracción.

Un `HolisticLandmarker` en modo VIDEO sigue los landmarks de un cuadro al
siguiente y no tiene cómo reiniciarse: reusarlo entre peticiones filtraría el
seguimiento de la anterior y los primeros cuadros saldrían distintos a los del
dataset (que usa un detector nuevo por video, con timestamps desde 0). Por eso
cada detector sirve para UNA sola extracción y después se cierra. Lo que cambia
entre las fuentes es cuándo se crea:

- `DetectoresFrescos`: al pedirlo (lo que se hacía antes; ~160 ms por petición).
- `ReservaPrecalentada`: antes, en segundo plano. La extracción recibe un
  detector recién creado y su salida es idéntica.

MediaPipe se importa solo para los tipos: este módulo se carga sin tenerlo.
"""

from __future__ import annotations

import logging
import queue
import threading
from collections.abc import Callable, Iterator
from concurrent.futures import ThreadPoolExecutor
from contextlib import AbstractContextManager, contextmanager
from typing import TYPE_CHECKING, Protocol

if TYPE_CHECKING:
    from mediapipe import Image
    from mediapipe.tasks.python.vision import HolisticLandmarkerResult

logger = logging.getLogger("senaplay.ia.detectores")


class DetectorHolistic(Protocol):
    """Lo que la extracción usa de un `HolisticLandmarker`."""

    def detect(self, imagen: Image) -> HolisticLandmarkerResult: ...

    def detect_for_video(self, imagen: Image, timestamp_ms: int) -> HolisticLandmarkerResult: ...

    def close(self) -> None: ...


class FuenteDetectores(Protocol):
    """Entrega detectores nuevos, de uso exclusivo y de una sola extracción."""

    def prestar(self) -> AbstractContextManager[DetectorHolistic]:
        """Detector sin uso previo; al salir del bloque se cierra, también si hubo un error."""
        ...

    def cerrar(self) -> None:
        """Libera lo que la fuente tenga guardado. Se puede llamar más de una vez."""
        ...


class DetectoresFrescos:
    """Crea el detector al prestarlo y lo cierra al terminar."""

    def __init__(self, crear: Callable[[], DetectorHolistic]) -> None:
        self._crear = crear

    @contextmanager
    def prestar(self) -> Iterator[DetectorHolistic]:
        detector = self._crear()
        try:
            yield detector
        finally:
            detector.close()

    def cerrar(self) -> None:
        """No guarda nada."""


class ReservaPrecalentada:
    """
    Mantiene hasta `tamano` detectores nuevos, creados en segundo plano por un
    solo hilo, y entrega uno por extracción.

    Nunca hace esperar: si no queda ninguno listo, `prestar` crea uno en el acto,
    como `DetectoresFrescos`. Al terminar se cierra el detector usado y se encarga
    un reemplazo, así la reserva se rellena sola sin pasar del tamaño. Si crear un
    detector falla en segundo plano, se registra y la reserva sigue: el siguiente
    `prestar` crea el suyo en el acto (y, si falla, el error le llega a quien pidió).

    La creación arranca en el constructor y no se espera: el servidor puede
    atender mientras se calienta la reserva.
    """

    def __init__(self, crear: Callable[[], DetectorHolistic], tamano: int) -> None:
        if tamano < 1:
            raise ValueError(f"El tamaño de la reserva debe ser al menos 1 (llegó {tamano})")
        self._crear = crear
        self._tamano = tamano
        self._listos: queue.Queue[DetectorHolistic] = queue.Queue()
        self._pedidos = 0                 # reemplazos en curso o en espera; bajo _candado
        self._cerrada = False             # bajo _candado
        self._candado = threading.Lock()
        self._ejecutor = ThreadPoolExecutor(max_workers=1, thread_name_prefix="detectores")
        for _ in range(tamano):
            self._pedir_reemplazo()

    @contextmanager
    def prestar(self) -> Iterator[DetectorHolistic]:
        try:
            detector = self._listos.get_nowait()
        except queue.Empty:
            detector = self._crear()
        try:
            yield detector
        finally:
            try:
                detector.close()
            finally:
                self._pedir_reemplazo()

    def cerrar(self) -> None:
        """Cierra los detectores guardados y deja de reponerlos. Se puede llamar más de una vez."""
        with self._candado:
            if self._cerrada:
                return
            self._cerrada = True
        # Los reemplazos aún no iniciados se descartan; el que corre termina y, al ver la
        # reserva cerrada, cierra su detector en vez de guardarlo.
        self._ejecutor.shutdown(wait=True, cancel_futures=True)
        while True:
            try:
                detector = self._listos.get_nowait()
            except queue.Empty:
                return
            _cerrar_sin_fallar(detector)

    def _pedir_reemplazo(self) -> None:
        with self._candado:
            if self._cerrada or self._listos.qsize() + self._pedidos >= self._tamano:
                return
            self._pedidos += 1
            self._ejecutor.submit(self._precalentar)

    def _precalentar(self) -> None:
        try:
            detector = self._crear()
        except Exception:
            logger.warning("No se pudo precalentar un detector; se creará al pedirlo",
                           exc_info=True)
            with self._candado:
                self._pedidos -= 1
            return
        with self._candado:
            self._pedidos -= 1
            if not self._cerrada:
                self._listos.put(detector)
                return
        _cerrar_sin_fallar(detector)


def _cerrar_sin_fallar(detector: DetectorHolistic) -> None:
    try:
        detector.close()
    except Exception:
        logger.warning("No se pudo cerrar un detector guardado", exc_info=True)
