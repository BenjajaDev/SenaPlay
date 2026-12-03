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

from collections.abc import Callable, Iterator
from contextlib import AbstractContextManager, contextmanager
from typing import TYPE_CHECKING, Protocol

if TYPE_CHECKING:
    from mediapipe import Image
    from mediapipe.tasks.python.vision import HolisticLandmarkerResult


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
