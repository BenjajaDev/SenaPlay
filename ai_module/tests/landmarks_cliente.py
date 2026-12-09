"""
Codificador de referencia de /clasificar_landmarks: hace en Python lo mismo que
hará el celular (src/features/camera/domain/landmarksPayload.js). Las pruebas lo usan para
mandar al servidor secuencias sintéticas «como las mandaría la app», y el fixture
tests/fixtures/landmarks_payload.json verifica que el JS produce los mismos bytes.
"""

from __future__ import annotations

import base64

import numpy as np

from inferencia.landmarks import VERSION_PROTOCOLO, PerfilLandmarks
from preprocessing.extraction import SecuenciaCruda


def _b64(arr: np.ndarray, dtype: str) -> str:
    return base64.b64encode(np.ascontiguousarray(arr, dtype=dtype).tobytes()).decode("ascii")


def frames_de_cliente(cruda: SecuenciaCruda, perfil: PerfilLandmarks) -> list[dict]:
    """
    Lo que entrega el extractor del WebView por cuadro: solo los puntos del perfil,
    aplanados, o None si esa parte no se detectó.
    """
    frames = []
    for t in range(len(cruda)):
        frames.append({
            "izq": cruda.manos[t, 0].ravel().tolist() if cruda.presencia_manos[t, 0] > 0.5 else None,
            "der": cruda.manos[t, 1].ravel().tolist() if cruda.presencia_manos[t, 1] > 0.5 else None,
            "pose": (cruda.pose[t, list(perfil.pose_indices)].ravel().tolist()
                     if cruda.presencia_pose[t] > 0.5 else None),
            "cara": (cruda.cara[t, list(perfil.cara_indices)].ravel().tolist()
                     if cruda.presencia_cara[t] > 0.5 else None),
        })
    return frames


def payload_desde_frames(frames: list[dict], perfil: PerfilLandmarks, fps: float) -> dict:
    n = len(frames)
    n_pose, n_cara = len(perfil.pose_indices), len(perfil.cara_indices)
    manos = np.zeros((n, 2, 21, 3), np.float32)
    pose = np.zeros((n, n_pose, 3), np.float32)
    cara = np.zeros((n, n_cara, 3), np.float32)
    pres_manos = np.zeros((n, 2), np.uint8)
    pres_pose = np.zeros(n, np.uint8)
    pres_cara = np.zeros(n, np.uint8)
    for t, f in enumerate(frames):
        for m, clave in enumerate(("izq", "der")):
            if f[clave] is not None:
                manos[t, m] = np.asarray(f[clave], np.float32).reshape(21, 3)
                pres_manos[t, m] = 1
        if f["pose"] is not None:
            pose[t] = np.asarray(f["pose"], np.float32).reshape(n_pose, 3)
            pres_pose[t] = 1
        if f["cara"] is not None:
            cara[t] = np.asarray(f["cara"], np.float32).reshape(n_cara, 3)
            pres_cara[t] = 1
    return {
        "version": VERSION_PROTOCOLO, "spec_id": perfil.spec_id, "n_frames": n, "fps": fps,
        "manos": _b64(manos, "<f4"), "presencia_manos": _b64(pres_manos, "u1"),
        "pose": _b64(pose, "<f4"), "presencia_pose": _b64(pres_pose, "u1"),
        "cara": _b64(cara, "<f4"), "presencia_cara": _b64(pres_cara, "u1"),
    }


def codificar(cruda: SecuenciaCruda, perfil: PerfilLandmarks, fps: float = 15.0) -> dict:
    return payload_desde_frames(frames_de_cliente(cruda, perfil), perfil, fps)
