"""
Landmarks extraídos en el celular (/clasificar_landmarks).

En vez de JPEG, la app manda los landmarks que ya calculó con MediaPipe en el
WebView. Para no mandar un JSON gigante solo viajan los puntos que el modelo
USA (el `PerfilLandmarks`, derivado de su FeatureSpec) y cada flujo va como
bytes en base64:

    manos             (N, 2, 21, 3) float32 little-endian, [izquierda, derecha] de la IMAGEN
    pose              (N, P, 3)     float32 LE, los índices de `perfil.pose_indices`
    cara              (N, C, 3)     float32 LE, los índices de `perfil.cara_indices`
    presencia_manos   (N, 2) uint8 (0 | 1)
    presencia_pose    (N,)   uint8
    presencia_cara    (N,)   uint8

Las coordenadas son las normalizadas de imagen de MediaPipe (x, y en [0, 1]
dentro del cuadro, z relativo), las mismas que `extraction.detectar_frame`.
Aquí se rellena la `SecuenciaCruda` completa (33 de pose, 478 de cara, ceros
en los puntos que no viajan) y de ahí en adelante el camino es el mismo que el
de los JPEG (inferencia/clasificar.py).

El contrato está duplicado en el celular
(src/features/camera/domain/landmarksPayload.js); el fixture
tests/fixtures/landmarks_payload.json lo comprueba en ambos lados.
"""

from __future__ import annotations

import base64
import binascii
import hashlib
import json
from dataclasses import dataclass
from typing import Any

import numpy as np
from pydantic import BaseModel, ConfigDict, Field

from inferencia.entrada import EntradaInvalida
from preprocessing.extraction import SecuenciaCruda
from preprocessing.spec import N_MANO, FeatureSpec

VERSION_PROTOCOLO = 1

# Las barreras de rechazo miden la muñeca (15 y 16) en el marco de los hombros (11 y 12):
# viajan aunque el modelo no use esos puntos.
POSE_PARA_BARRERAS = (11, 12, 15, 16)

# Rangos razonables de lo que entrega MediaPipe: x, y normalizados pueden salir un poco del
# cuadro (mano a medio salir), z es relativa a la cadera/muñeca. Fuera de esto es un error.
RANGO_XY = (-3.0, 4.0)
RANGO_Z = (-5.0, 5.0)


@dataclass(frozen=True)
class PerfilLandmarks:
    """Qué puntos de pose y de cara usa el modelo activo (y por tanto debe mandar el celular)."""

    pose_indices: tuple[int, ...]
    cara_indices: tuple[int, ...]

    @classmethod
    def desde_spec(cls, spec: FeatureSpec) -> PerfilLandmarks:
        pose = sorted(set(spec.pose_indices) | set(POSE_PARA_BARRERAS))
        return cls(pose_indices=tuple(pose), cara_indices=tuple(spec.cara_indices))

    @property
    def spec_id(self) -> str:
        """Huella corta: si el servidor cambia de modelo, un celular con otro perfil falla claro."""
        crudo = json.dumps([VERSION_PROTOCOLO, list(self.pose_indices), list(self.cara_indices)],
                           separators=(",", ":"))
        return hashlib.sha1(crudo.encode()).hexdigest()[:12]

    def anuncio(self) -> dict[str, Any]:
        return {"version": VERSION_PROTOCOLO, "spec_id": self.spec_id,
                "pose_indices": list(self.pose_indices), "cara_indices": list(self.cara_indices)}


class SolicitudLandmarks(BaseModel):
    """Cuerpo de POST /clasificar_landmarks (flujos en base64: ver el docstring del módulo)."""

    model_config = ConfigDict(extra="forbid")

    version: int
    spec_id: str = Field(max_length=64)
    n_frames: int = Field(ge=1, le=100_000)
    fps: float = Field(gt=0, le=60, allow_inf_nan=False)
    manos: str
    presencia_manos: str
    pose: str
    presencia_pose: str
    cara: str
    presencia_cara: str


def _largo_b64(n_bytes: int) -> int:
    return 4 * ((n_bytes + 2) // 3)


def _bytes(datos: str, nombre: str, n_bytes: int) -> bytes:
    # El largo exacto se comprueba ANTES de decodificar: no se reserva memoria por un texto
    # que ya se sabe inválido.
    if len(datos) != _largo_b64(n_bytes):
        raise EntradaInvalida(422, f"«{nombre}» trae {len(datos)} caracteres base64; "
                                   f"se esperaban {_largo_b64(n_bytes)} ({n_bytes} bytes)")
    try:
        crudo = base64.b64decode(datos, validate=True)
    except (binascii.Error, ValueError):
        raise EntradaInvalida(422, f"«{nombre}» no es base64 válido") from None
    if len(crudo) != n_bytes:   # relleno inconsistente
        raise EntradaInvalida(422, f"«{nombre}» no es base64 válido")
    return crudo


def _flotantes(datos: str, nombre: str, forma: tuple[int, ...]) -> np.ndarray:
    crudo = _bytes(datos, nombre, int(np.prod(forma)) * 4)
    arr = np.frombuffer(crudo, dtype="<f4").astype(np.float32).reshape(forma)
    if not np.isfinite(arr).all():
        raise EntradaInvalida(422, f"«{nombre}» tiene valores no finitos (NaN o infinito)")
    for ejes, (minimo, maximo) in ((slice(0, 2), RANGO_XY), (slice(2, 3), RANGO_Z)):
        parte = arr[..., ejes]
        if parte.size and (parte.min() < minimo or parte.max() > maximo):
            raise EntradaInvalida(422, f"«{nombre}» tiene coordenadas fuera del rango "
                                       f"permitido [{minimo:g}, {maximo:g}]")
    return arr


def _presencia(datos: str, nombre: str, forma: tuple[int, ...]) -> np.ndarray:
    crudo = _bytes(datos, nombre, int(np.prod(forma)))
    arr = np.frombuffer(crudo, dtype=np.uint8).reshape(forma)
    if arr.size and arr.max() > 1:
        raise EntradaInvalida(422, f"«{nombre}» solo admite 0 o 1")
    return arr.astype(np.float32)


def a_secuencia_cruda(req: SolicitudLandmarks, perfil: PerfilLandmarks,
                      max_cuadros: int) -> SecuenciaCruda:
    """
    Valida la solicitud y arma la `SecuenciaCruda` completa. Lanza `EntradaInvalida`
    (422, mensaje en español) ante cualquier problema; no devuelve datos a medias.
    """
    if req.version != VERSION_PROTOCOLO:
        raise EntradaInvalida(422, f"Versión del protocolo de landmarks no admitida: {req.version} "
                                   f"(el servidor habla la {VERSION_PROTOCOLO})")
    if req.spec_id != perfil.spec_id:
        raise EntradaInvalida(422, "Los landmarks no corresponden al modelo activo del servidor "
                                   f"(spec_id {req.spec_id[:20]!r}, se esperaba {perfil.spec_id!r}); "
                                   "la app debe volver a leer GET / y usar sus índices")
    n = req.n_frames
    if n > max_cuadros:
        raise EntradaInvalida(422, f"El tramo trae {n} cuadros; el máximo es {max_cuadros}")

    n_pose, n_cara = len(perfil.pose_indices), len(perfil.cara_indices)
    manos = _flotantes(req.manos, "manos", (n, 2, N_MANO, 3))
    pose = _flotantes(req.pose, "pose", (n, n_pose, 3))
    cara = _flotantes(req.cara, "cara", (n, n_cara, 3))
    pres_manos = _presencia(req.presencia_manos, "presencia_manos", (n, 2))
    pres_pose = _presencia(req.presencia_pose, "presencia_pose", (n,))
    pres_cara = _presencia(req.presencia_cara, "presencia_cara", (n,))

    cruda = SecuenciaCruda.vacia(n, req.fps)
    # Como `frames_a_secuencia`: lo ausente queda en ceros aunque el cliente mande otra cosa.
    cruda.manos[:] = manos * pres_manos[..., None, None]
    cruda.presencia_manos[:] = pres_manos
    cruda.pose[:, list(perfil.pose_indices)] = pose * pres_pose[:, None, None]
    cruda.presencia_pose[:] = pres_pose
    cruda.cara[:, list(perfil.cara_indices)] = cara * pres_cara[:, None, None]
    cruda.presencia_cara[:] = pres_cara
    cruda.info = {"origen": "landmarks", "fps_fuente": req.fps}
    return cruda
