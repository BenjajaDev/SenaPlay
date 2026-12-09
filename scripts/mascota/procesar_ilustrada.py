#!/usr/bin/env python3
"""Procesa el Gesti ilustrado (raster pintado, fondo blanco) para la app.

Entrada : carpeta con saluda, senala, celebra y piensa (.png/.jpg/.jpeg/.webp).
Salida  : assets/mascota/gesti_<pose>.png (+ @2x, @3x) y gesti_meta.json.

Qué hace, en orden:
  1. Quita el fondo blanco por inundación desde los bordes (los blancos
     interiores, como ojos y brillos, se conservan) y suaviza el borde con un
     alfa antialias sin halo blanco (descontamina el color del borde).
  2. Normaliza el encuadre: mismo tamaño aparente del cuerpo en todas las
     poses (se mide el componente más grande, sin sus efectos sueltos), pies a
     la misma altura y torso centrado, en un lienzo cuadrado con margen.
  3. Detecta los ojos (o lee assets/mascota/src/config.json si existe) y muestrea
     el color de párpado. Todo va a gesti_meta.json en coordenadas 0..1.

Antes del encuadre, y por defecto, recolorea el arte al tricahue y le pone la marca:
cuerpo lima -> oliva, alas/cola moradas -> azul, mancha y puntas de cresta magenta
-> rojo, vientre amarillo intacto; la bufanda (polígono por pose en config.json) pasa
al violeta de marca (--bufanda violeta, con degradé #8F1EAE -> #D333FF y emblema
dorado), a dorado de marca (dorada) o se deja como está (original). Después del
encuadre, --borde agrega un contorno tipo sticker de color de marca. Todo local, en
Lab y conservando el sombreado pintado.

Dependencias (no son del proyecto; se instalan solo para correr esto):
    pip install pillow numpy scipy

Uso:
    python3 scripts/mascota/procesar_ilustrada.py <carpeta_entrada> [--hoja hoja.png]
    python3 scripts/mascota/procesar_ilustrada.py <carpeta_entrada> --salida /tmp/prueba
    python3 scripts/mascota/procesar_ilustrada.py <carpeta_entrada> --bufanda dorada --borde violeta --puntas azul
    python3 scripts/mascota/procesar_ilustrada.py <carpeta_entrada> --sin-recolor --borde ninguno   # arte original
    python3 scripts/mascota/procesar_ilustrada.py --autoprueba
"""
from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage

POSES = ("saluda", "senala", "celebra", "piensa")
EXTENSIONES = (".png", ".jpg", ".jpeg", ".webp")
DENSIDADES = (("", 1), ("@2x", 2), ("@3x", 3))

BASE_PX = 160  # tamaño 1x: el mismo que usan hoy los PNG de la app
ALTO_CUERPO = 0.78  # alto del cuerpo respecto del lienzo
SUELO = 0.94  # y normalizada de los pies
MARGEN = 0.03  # margen mínimo para efectos sueltos (arcos, destellos)
TOLERANCIA_BLANCO = 18  # 255 - tol: lo que cuenta como "casi blanco"
AREA_MINIMA = 0.0003  # componentes más chicos (fracción de la imagen) son ruido
# Debe coincidir con LID_GROW de src/shared/ui/mascot/Mascot.js (solo para la hoja).
PARPADO_ESCALA = 1.14

RAIZ = Path(__file__).resolve().parents[2]
SALIDA_POR_DEFECTO = RAIZ / "assets" / "mascota"
CONFIG_POR_DEFECTO = SALIDA_POR_DEFECTO / "src" / "config.json"


# ---------------------------------------------------------------------------
# Fondo
# ---------------------------------------------------------------------------
def quitar_fondo(rgb: np.ndarray, tol: int = TOLERANCIA_BLANCO) -> tuple[np.ndarray, np.ndarray]:
    """Devuelve (rgba uint8, fondo bool). El fondo es el blanco conectado a los bordes."""
    px = rgb.astype(np.int16)
    casi_blanco = (px.min(axis=2) >= 255 - tol) & ((px.max(axis=2) - px.min(axis=2)) <= tol + 6)
    etiquetas, _ = ndimage.label(casi_blanco)  # 4-conectividad: no se cuela por esquinas
    en_borde = np.unique(np.concatenate([etiquetas[0], etiquetas[-1], etiquetas[:, 0], etiquetas[:, -1]]))
    fondo = np.isin(etiquetas, en_borde[en_borde > 0])

    alto, ancho = fondo.shape
    banda_px = float(min(4, max(1, round(max(alto, ancho) / 400))))
    dist = ndimage.distance_transform_edt(~fondo)
    interior = (~fondo) & (dist > banda_px)
    if not interior.any():  # imagen sin interior claro: sin suavizado
        interior = ~fondo
    # Color "puro" de referencia: el del interior más cercano a cada píxel.
    _, (iy, ix) = ndimage.distance_transform_edt(~interior, return_indices=True)
    ref = px[iy, ix].astype(np.float32)

    banda = (~fondo) & (dist <= banda_px)
    p = px.astype(np.float32)
    d = ref - 255.0
    den = (d * d).sum(axis=2)
    num = ((p - 255.0) * d).sum(axis=2)
    alfa = np.where(den > 900.0, np.clip(num / np.maximum(den, 1.0), 0.0, 1.0), 1.0)
    alfa = np.where(banda, alfa, 1.0)
    alfa[fondo] = 0.0

    # Descontaminación: C = W + (p - W) / a, o el color de referencia si a es mínima.
    seguro = np.maximum(alfa, 0.12)[..., None]
    limpio = np.clip(255.0 + (p - 255.0) / seguro, 0.0, 255.0)
    limpio = np.where((alfa < 0.12)[..., None], ref, limpio)
    color = np.where(banda[..., None], limpio, p)

    rgba = np.dstack([color, alfa * 255.0]).round().clip(0, 255).astype(np.uint8)
    rgba[fondo, :3] = 0
    return rgba, fondo


def quitar_ruido(rgba: np.ndarray) -> np.ndarray:
    """Borra islas diminutas (restos de JPG). Los destellos y arcos de verdad sobreviven."""
    solido = rgba[..., 3] > 127
    etiquetas, n = ndimage.label(solido, structure=np.ones((3, 3)))
    if n == 0:
        return rgba
    areas = ndimage.sum(solido, etiquetas, index=np.arange(1, n + 1))
    minimo = AREA_MINIMA * solido.size
    chicos = np.isin(etiquetas, np.where(areas < minimo)[0] + 1)
    rgba = rgba.copy()
    rgba[chicos] = 0
    return rgba


# ---------------------------------------------------------------------------
# Medidas del cuerpo
# ---------------------------------------------------------------------------
def componente_principal(rgba: np.ndarray) -> np.ndarray:
    solido = rgba[..., 3] > 127
    etiquetas, n = ndimage.label(solido, structure=np.ones((3, 3)))
    if n == 0:
        raise ValueError("la imagen no tiene contenido tras quitar el fondo")
    areas = ndimage.sum(solido, etiquetas, index=np.arange(1, n + 1))
    return etiquetas == (int(np.argmax(areas)) + 1)


def medir_cuerpo(cuerpo: np.ndarray) -> dict:
    ys, xs = np.where(cuerpo)
    y0, y1 = int(ys.min()), int(ys.max())
    alto = y1 - y0 + 1
    # Centro horizontal: torso y patas (60–95 % de la altura), donde las alas
    # extendidas o levantadas pesan menos que en la cabeza.
    franja = (ys >= y0 + 0.60 * alto) & (ys <= y0 + 0.95 * alto)
    cx = float(np.median(xs[franja])) if franja.any() else float(xs.mean())
    return {"x0": int(xs.min()), "x1": int(xs.max()), "y0": y0, "y1": y1, "alto": alto, "cx": cx}


# ---------------------------------------------------------------------------
# Ojos y párpado
# ---------------------------------------------------------------------------
def detectar_ojos(rgb: np.ndarray, rgba: np.ndarray, cuerpo: np.ndarray, medida: dict) -> list[dict]:
    """Busca los ojos a partir del iris (mancha marrón oscura, redonda, rodeada de blanco).

    Luego suma la esclerótica (píxeles casi blancos cercanos al iris) para medir
    el ojo completo; así también sirve para ojos que miran hacia un lado.
    Devuelve ojos en píxeles de la imagen origen: [{cx, cy, rx, ry}, ...] (izq. a der.).
    """
    px = rgb.astype(np.int16)
    r, g, b = px[..., 0], px[..., 1], px[..., 2]
    # Marrón oscuro (iris y pupila). El oliva de los contornos tiene g > r y el
    # violeta de las alas b > r, así que quedan fuera.
    marron = (px.max(axis=2) < 170) & (r >= g) & (r > b + 12) & (rgba[..., 3] > 200)
    blanco = (px.min(axis=2) >= 185) & ((px.max(axis=2) - px.min(axis=2)) <= 45) & (rgba[..., 3] > 200)
    alto = medida["alto"]
    etiquetas, n = ndimage.label(ndimage.binary_closing(marron, iterations=1))
    yy, xx = np.mgrid[0:rgb.shape[0], 0:rgb.shape[1]]
    candidatos = []
    for i in range(1, n + 1):
        ys, xs = np.where(etiquetas == i)
        w, h = xs.max() - xs.min() + 1, ys.max() - ys.min() + 1
        if not (0.035 * alto <= w <= 0.16 * alto and 0.035 * alto <= h <= 0.16 * alto) or not 0.6 <= w / h <= 1.6:
            continue
        icx, icy, ir = (xs.min() + xs.max() + 1) / 2, (ys.min() + ys.max() + 1) / 2, max(w, h) / 2
        if icy > medida["y0"] + 0.42 * alto:  # los ojos están en la cabeza, no en el pico ni el cuerpo
            continue
        zona = np.hypot(xx - icx, yy - icy) <= 2.1 * ir
        esclera = zona & blanco & ~marron
        if esclera.sum() < 0.5 * np.pi * ir * ir:  # sin blanco alrededor no es un ojo
            continue
        ojo = esclera | (np.hypot(xx - icx, yy - icy) <= ir)
        # Solo la parte conectada al iris (descarta blancos sueltos del pico, brillos de la bufanda).
        comp, _ = ndimage.label(ndimage.binary_dilation(ojo, iterations=1))
        ojo &= comp == comp[int(icy), int(icx)]
        oy, ox = np.where(ojo)
        candidatos.append({"area": int(ojo.sum()), "cx": (ox.min() + ox.max() + 1) / 2, "cy": (oy.min() + oy.max() + 1) / 2,
                           "rx": (ox.max() - ox.min() + 1) / 2, "ry": (oy.max() - oy.min() + 1) / 2})
    candidatos.sort(key=lambda c: -c["area"])
    ojos = []
    for c in candidatos:
        if all(abs(c["cx"] - o["cx"]) > c["rx"] for o in ojos):
            ojos.append(c)
        if len(ojos) == 2:
            break
    if len(ojos) == 2 and abs(ojos[0]["cy"] - ojos[1]["cy"]) > 0.15 * alto:
        ojos = ojos[:1]
    ojos.sort(key=lambda o: o["cx"])
    return [{k: float(o[k]) for k in ("cx", "cy", "rx", "ry")} for o in ojos]


def leer_config(ruta: Path | None) -> dict:
    """config.json: {"ojos": {pose: [...]}, "bufanda": {pose: {"poligono": [[x, y], ...]}}}.

    Acepta también el formato antiguo de ojos.json (las poses en la raíz, solo ojos).
    """
    if not ruta or not Path(ruta).is_file():
        return {"ojos": {}, "bufanda": {}}
    datos = json.loads(Path(ruta).read_text(encoding="utf-8"))
    if "ojos" in datos or "bufanda" in datos:
        return {"ojos": datos.get("ojos", {}), "bufanda": datos.get("bufanda", {})}
    return {"ojos": {k: v for k, v in datos.items() if not k.startswith("_")}, "bufanda": {}}


def leer_ojos_manuales(config: dict | Path | None, pose: str, ancho: int, alto: int):
    """Ojos de config["ojos"]: {pose: [{cx, cy, rx, ry}]} en 0..1 de la imagen origen. None = detectar."""
    if not isinstance(config, dict):
        config = leer_config(config)
    datos = config.get("ojos", {})
    if pose not in datos:
        return None
    return [{"cx": o["cx"] * ancho, "cy": o["cy"] * alto, "rx": o["rx"] * ancho, "ry": o["ry"] * alto}
            for o in datos[pose]]


def color_parpado(rgba: np.ndarray, ojos: list[dict], respaldo: str = "#8DB82B") -> tuple[str, str]:
    """Mediana de los píxeles de la cabeza en un anillo sobre cada ojo.

    Se descartan los píxeles que no son piel de la cabeza (cejas, contornos,
    mejillas rosadas: solo se aceptan verdes) para que la mediana no se ensucie.
    """
    muestras = []
    alto, ancho = rgba.shape[:2]
    yy, xx = np.mgrid[0:alto, 0:ancho]
    for o in ojos:
        r = np.hypot((xx - o["cx"]) / o["rx"], (yy - o["cy"]) / o["ry"])
        arriba = (yy - o["cy"]) / o["ry"] < 0.2  # arriba y a los costados del ojo
        zona = (r >= 1.5) & (r <= 2.3) & arriba & (rgba[..., 3] > 250)
        px = rgba[zona][:, :3].astype(np.int16)
        verde = (px[:, 1] > px[:, 0] + 5) & (px[:, 1] > px[:, 2] + 40) & (px.max(axis=1) > 110)
        muestras.append(px[verde])
    muestras = np.concatenate(muestras) if muestras else np.zeros((0, 3))
    if len(muestras) < 8:
        base = _hex_rgb(respaldo)  # color de la cabeza si no hay muestra suficiente
        return respaldo, _hex(base * 0.78)
    mediana = np.median(muestras, axis=0)
    return _hex(mediana), _hex(mediana * 0.78)


def _hex(c) -> str:
    r, g, b = (int(round(float(v))) for v in c)
    return f"#{r:02X}{g:02X}{b:02X}"


# ---------------------------------------------------------------------------
# Recoloreado al tricahue (local, sin IA) con la marca en la bufanda
# ---------------------------------------------------------------------------
# Idea: cada familia de color (lima, morado, magenta, amarillo de la bufanda) se
# detecta por tono con transiciones suaves y se re-mapea en Lab con una rampa
# monótona sobre la luminancia original: el sombreado pintado y la textura
# (variaciones de L) se conservan, solo cambian tono y croma. El píxel final es
# una mezcla ponderada con el original, así que no quedan bordes duros ni halos.
# Cada rampa son pares (L origen, color destino); los destinos salen de
# `mascotColors` y de la paleta de marca (src/shared/theme/tokens).
RAMPA_OLIVA = [(20, "#2B360C"), (35, "#46561A"), (57, "#6E7F2E"), (67, "#7F9138"), (79, "#98AB4C"), (89, "#B8CA76"), (96, "#DCE7B0")]
RAMPA_AZUL = [(20, "#102A50"), (30, "#193F73"), (41, "#2F6FB5"), (48, "#4A87C8"), (58, "#5E97D4"), (70, "#A2C6EC"), (85, "#E0EEFB")]
RAMPA_AZUL_CLARO = [(20, "#193F73"), (30, "#2F6FB5"), (45, "#5E97D4"), (65, "#A2C6EC"), (85, "#E0EEFB")]  # puntas de las alas
RAMPA_ROJA = [(25, "#6B1624"), (35, "#8E1F2E"), (50, "#C8323C"), (60, "#E0596A"), (70, "#F28A96"), (88, "#FBD0D5")]
# Bufanda: el amarillo original (L ~ 81 de mediana) pasa al violeta de marca.
RAMPA_VIOLETA = [(25, "#3F0C52"), (55, "#52106A"), (72, "#6E1789"), (80, "#8F1EAE"), (86, "#B450CF"), (92, "#DCA0EE"), (97, "#F6E3FC")]
RAMPA_DORADA = [(25, "#7A5A00"), (55, "#B98A12"), (72, "#D9AE2C"), (82, "#F2C94C"), (90, "#FFE08A"), (97, "#FFF4D0")]
# El emblema (trazo morado/malva de la colita) pasa a dorado para leerse sobre el violeta.
RAMPA_EMBLEMA = [(15, "#D9AE2C"), (40, "#E8BE3C"), (60, "#F2C94C"), (85, "#FFE08A")]
VIOLETA_FIN = "#D333FF"  # primaryAlt: el degradé de la bufanda va de #8F1EAE a este
BUFANDA_MODOS = ("violeta", "dorada", "original")
PUNTAS_MODOS = ("dorado", "azul")
BUFANDA_DEFECTO = "violeta"
PUNTAS_DEFECTO = "dorado"


def _hex_rgb(h: str) -> np.ndarray:
    return np.array([int(h[i:i + 2], 16) for i in (1, 3, 5)], dtype=np.float64)


_M_RGB_XYZ = np.array([[0.4124564, 0.3575761, 0.1804375], [0.2126729, 0.7151522, 0.0721750], [0.0193339, 0.1191920, 0.9503041]])
_BLANCO_D65 = np.array([0.95047, 1.0, 1.08883])


def rgb_a_lab(rgb: np.ndarray) -> np.ndarray:
    """sRGB 0..255 (…, 3) -> Lab (…, 3)."""
    c = np.asarray(rgb, dtype=np.float64) / 255.0
    lin = np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)
    xyz = (lin @ _M_RGB_XYZ.T) / _BLANCO_D65
    f = np.where(xyz > 216 / 24389, np.cbrt(xyz), (24389 / 27 * xyz + 16) / 116)
    return np.stack([116 * f[..., 1] - 16, 500 * (f[..., 0] - f[..., 1]), 200 * (f[..., 1] - f[..., 2])], axis=-1)


def lab_a_rgb(lab: np.ndarray) -> np.ndarray:
    """Lab (…, 3) -> sRGB 0..255 (recortado al gamut)."""
    fy = (lab[..., 0] + 16) / 116
    fx = fy + lab[..., 1] / 500
    fz = fy - lab[..., 2] / 200
    f = np.stack([fx, fy, fz], axis=-1)
    xyz = np.where(f ** 3 > 216 / 24389, f ** 3, (116 * f - 16) / (24389 / 27)) * _BLANCO_D65
    lin = np.clip(xyz @ np.linalg.inv(_M_RGB_XYZ).T, 0.0, 1.0)
    c = np.where(lin <= 0.0031308, lin * 12.92, 1.055 * np.power(lin, 1 / 2.4) - 0.055)
    return np.clip(c * 255.0, 0.0, 255.0)


def _rampa(rampa):
    """Prepara (L origen, Lab destino) de una rampa de pares (L, '#hex')."""
    ls = np.array([p[0] for p in rampa], dtype=np.float64)
    lab = rgb_a_lab(np.array([_hex_rgb(p[1]) for p in rampa]))
    return ls, lab


def aplicar_rampa(l_origen: np.ndarray, rampa) -> np.ndarray:
    """Lab destino (…, 3) para cada L de origen: interpolación lineal por tramos, constante fuera de la rampa."""
    ls, lab = _rampa(rampa)
    return np.stack([np.interp(l_origen, ls, lab[:, i]) for i in range(3)], axis=-1)


def _suave(x, a, b):
    """smoothstep: 0 en a, 1 en b (a < b)."""
    t = np.clip((x - a) / (b - a), 0.0, 1.0)
    return t * t * (3 - 2 * t)


def tono_sat_val(rgb: np.ndarray):
    """(tono 0..360, saturación 0..1, valor 0..1) con numpy puro."""
    p = rgb.astype(np.float32) / 255.0
    mx, mn = p.max(axis=2), p.min(axis=2)
    d = mx - mn
    r, g, b = p[..., 0], p[..., 1], p[..., 2]
    with np.errstate(divide="ignore", invalid="ignore"):
        h = np.where(mx == r, ((g - b) / d) % 6, np.where(mx == g, (b - r) / d + 2, (r - g) / d + 4)) * 60.0
    h = np.where(d == 0, 0.0, h)
    s = np.where(mx == 0, 0.0, d / np.where(mx == 0, 1, mx))
    return h, s, mx


def pesos_color(rgb: np.ndarray) -> dict:
    """Peso 0..1 de cada familia por píxel (tono, con saturación y valor mínimos)."""
    h, s, v = tono_sat_val(rgb)
    cromatico = _suave(s, 0.18, 0.38) * _suave(v, 0.12, 0.25)
    lima = _suave(h, 53, 63) * (1 - _suave(h, 115, 130))
    morado = _suave(h, 240, 255) * (1 - _suave(h, 300, 312))
    magenta = _suave(h, 306, 316) * (1 - _suave(h, 340, 352))
    amarillo = (1 - _suave(h, 54, 62)) * _suave(h, 18, 28)  # incluye la sombra anaranjada
    return {"lima": lima * cromatico, "morado": morado * cromatico, "magenta": magenta * cromatico,
            "amarillo": amarillo * cromatico}


def _mezclar(rgb: np.ndarray, destino_rgb: np.ndarray, peso: np.ndarray) -> np.ndarray:
    return rgb + (destino_rgb - rgb) * peso[..., None]


def mascara_poligono(poligono, forma, suavizado: float | None = None) -> np.ndarray:
    """Polígono normalizado [[x, y], ...] (0..1) -> máscara 0..1 con borde suave de ~medio píxel."""
    alto, ancho = forma[:2]
    k = 4  # sobremuestreo para un borde con antialias
    img = Image.new("L", (ancho * k, alto * k), 0)
    ImageDraw.Draw(img).polygon([(x * ancho * k, y * alto * k) for x, y in poligono], fill=255)
    m = np.asarray(img.resize((ancho, alto), Image.BOX), dtype=np.float32) / 255.0
    sigma = suavizado if suavizado is not None else max(0.5, max(alto, ancho) / 1200)
    return ndimage.gaussian_filter(m, sigma)


def bufanda_automatica(rgb: np.ndarray, rgba: np.ndarray) -> np.ndarray:
    """Máscara aproximada de la bufanda sin polígono: la parte superior del amarillo grande.

    El amarillo de la bufanda y el del vientre están pegados (misma pieza). Se corta
    donde el ancho del componente tiene su mínimo entre las dos masas (cuello/pecho).
    Solo es un respaldo: para precisión define el polígono de la pose en config.json.
    """
    h, s, v = tono_sat_val(rgb)
    amarillo = (h >= 25) & (h <= 58) & (s > 0.3) & (v > 0.45) & (rgba[..., 3] > 200)
    amarillo = ndimage.binary_opening(amarillo)
    etiquetas, n = ndimage.label(amarillo)
    if n == 0:
        return np.zeros(rgb.shape[:2], np.float32)
    areas = ndimage.sum(amarillo, etiquetas, index=np.arange(1, n + 1))
    grande = etiquetas == (int(np.argmax(areas)) + 1)
    ancho_fila = ndimage.uniform_filter1d(grande.sum(axis=1).astype(np.float64), size=max(3, rgb.shape[0] // 40))
    ys = np.where(grande.any(axis=1))[0]
    y0, y1 = int(ys.min()), int(ys.max())
    tercio = max(1, (y1 - y0) // 3)
    pico = y0 + int(np.argmax(ancho_fila[y0:y0 + tercio]))
    tramo = ancho_fila[pico:y0 + 2 * tercio]
    corte = pico + int(np.argmin(tramo)) if len(tramo) else y0 + tercio
    mascara = np.zeros(rgb.shape[:2], np.float32)
    mascara[:corte + 1] = 1.0
    return ndimage.gaussian_filter(mascara, 0.8)


def puntas_de_alas(rgb: np.ndarray, rgba: np.ndarray, excluir: np.ndarray) -> np.ndarray:
    """Máscara 0..1 de las puntas doradas de las alas: amarillo pegado al morado, fuera de la pieza grande.

    Los destellos y arcos amarillos (sueltos, sin tocar el morado) no entran.
    """
    h, s, v = tono_sat_val(rgb)
    amarillo = (h >= 25) & (h <= 58) & (s > 0.3) & (v > 0.45) & (rgba[..., 3] > 200)
    amarillo = ndimage.binary_opening(amarillo)
    morado = (h >= 240) & (h <= 310) & (s > 0.25)
    cerca_morado = ndimage.binary_dilation(morado, iterations=max(2, rgb.shape[0] // 70))
    etiquetas, n = ndimage.label(amarillo)
    if n == 0:
        return np.zeros(rgb.shape[:2], np.float32)
    areas = ndimage.sum(amarillo, etiquetas, index=np.arange(1, n + 1))
    grande = int(np.argmax(areas)) + 1
    toca = ndimage.maximum(cerca_morado, etiquetas, index=np.arange(1, n + 1)) > 0
    elegidas = [i + 1 for i in range(n) if toca[i] and i + 1 != grande]
    mascara = np.isin(etiquetas, elegidas) & ~(excluir > 0.5)
    mascara = ndimage.binary_dilation(mascara, iterations=1)  # incluye el borde anaranjado
    return ndimage.gaussian_filter(mascara.astype(np.float32), 0.7)


def recolorear(rgb: np.ndarray, rgba: np.ndarray, bufanda: str = "violeta", puntas: str = "dorado",
               poligono_bufanda=None) -> np.ndarray:
    """Devuelve un rgba nuevo con Gesti en colores de tricahue y la bufanda de marca.

    rgb  : imagen original (para detectar por tono sin contaminar con el fondo).
    rgba : imagen sin fondo, misma forma (se recolorea esta).
    poligono_bufanda : [[x, y], ...] en 0..1 de la imagen, o None (detección automática).
    """
    if bufanda not in BUFANDA_MODOS or puntas not in PUNTAS_MODOS:
        raise ValueError(f"bufanda {BUFANDA_MODOS}, puntas {PUNTAS_MODOS}")
    color = rgba[..., :3].astype(np.float32)
    lab = rgb_a_lab(color)
    luz = lab[..., 0]
    w = pesos_color(color.astype(np.uint8))

    # Zona de bufanda: polígono (o corte automático) por la pieza amarilla.
    if poligono_bufanda:
        zona = mascara_poligono(poligono_bufanda, rgb.shape)
    else:
        zona = bufanda_automatica(rgb, rgba) if bufanda != "original" else np.zeros(rgb.shape[:2], np.float32)

    out = color.copy()
    # Emblema de la colita: lo que no es amarillo ni verde y está rodeado de amarillo (huecos del
    # amarillo dentro de la zona). No pasa a azul/rojo con las alas; se trata aparte.
    amarillo_zona = (w["amarillo"] * zona) > 0.5
    hueco = ndimage.binary_fill_holes(amarillo_zona) & ~amarillo_zona & (w["lima"] < 0.3) & (zona > 0.5)
    emblema = ndimage.gaussian_filter(hueco.astype(np.float32), 0.6) * (1 - w["amarillo"])
    fuera = 1.0 - np.clip(emblema * 1.5, 0.0, 1.0)

    def pintar(peso, rampa, base=None):
        nonlocal out
        destino = lab_a_rgb(aplicar_rampa(luz, rampa) if base is None else base)
        out = _mezclar(out, destino, np.clip(peso, 0.0, 1.0))

    pintar(w["lima"], RAMPA_OLIVA)
    pintar(w["morado"] * fuera, RAMPA_AZUL)
    pintar(w["magenta"] * fuera, RAMPA_ROJA)

    if puntas == "azul":
        tip = puntas_de_alas(rgb, rgba, zona) * w["amarillo"]
        pintar(tip, RAMPA_AZUL_CLARO)

    if bufanda != "original":
        yy, xx = np.mgrid[0:rgb.shape[0], 0:rgb.shape[1]].astype(np.float32)
        in_zona = zona > 0.05
        if bufanda == "violeta" and in_zona.any():
            ys, xs = np.where(in_zona)
            u = ((xx - xs.min()) / max(1, xs.max() - xs.min()) + (yy - ys.min()) / max(1, ys.max() - ys.min())) / 2.0
            u = np.clip(u, 0.0, 1.0)
            base = aplicar_rampa(luz, RAMPA_VIOLETA)
            inicio, fin = rgb_a_lab(_hex_rgb("#8F1EAE")), rgb_a_lab(_hex_rgb(VIOLETA_FIN))
            base = base + (fin - inicio) * u[..., None] * 0.85  # degradé de marca #8F1EAE -> #D333FF
            base[..., 0] = np.clip(base[..., 0], 0.0, 99.0)
            pintar(w["amarillo"] * zona, None, base=base)
            pintar(emblema, RAMPA_EMBLEMA)  # emblema -> dorado, legible sobre el violeta
        elif bufanda == "dorada":
            pintar(w["amarillo"] * zona, RAMPA_DORADA)

    rgba_out = rgba.copy()
    rgba_out[..., :3] = np.clip(np.round(out), 0, 255).astype(np.uint8)
    return rgba_out


# ---------------------------------------------------------------------------
# Borde tipo sticker
# ---------------------------------------------------------------------------
BORDE_MODOS = ("violeta", "violeta-blanco", "blanco", "ninguno")
BORDE_DEFECTO = "violeta-blanco"
# (fracción del lado del lienzo, color) de adentro hacia afuera.
BORDE_CAPAS = {
    "violeta": [(0.022, "#8F1EAE")],
    "violeta-blanco": [(0.020, "#8F1EAE"), (0.007, "#FFFFFF")],
    "blanco": [(0.022, "#FFFFFF")],
    "ninguno": [],
}


def ancho_borde(modo: str) -> float:
    """Fracción total del lado que ocupa el borde por fuera de la silueta."""
    return sum(f for f, _ in BORDE_CAPAS[modo])


def agregar_borde(img: Image.Image, modo: str) -> Image.Image:
    """Contorno de color alrededor de la silueta del cuerpo (no de destellos ni arcos sueltos)."""
    if modo == "ninguno":
        return img
    a = np.asarray(img.convert("RGBA"), dtype=np.float32) / 255.0
    alfa = a[..., 3]
    solido = alfa > 0.5
    etiquetas, n = ndimage.label(solido, structure=np.ones((3, 3)))
    if n == 0:
        return img
    areas = ndimage.sum(solido, etiquetas, index=np.arange(1, n + 1))
    # Se contornean las piezas grandes (cuerpo, alas, brazo), no las motas ni los arcos.
    cuerpo = np.isin(etiquetas, np.where(areas >= 0.05 * areas.max())[0] + 1)
    lado = img.width
    # Distancia al borde subpíxel: la distancia a los píxeles sólidos menos lo que el alfa ya cubre.
    dist = ndimage.distance_transform_edt(~cuerpo)
    dist = np.where(cuerpo, 0.0, np.maximum(dist - 0.5, 0.0))
    capas, radio = [], 0.0
    for fraccion, hexa in BORDE_CAPAS[modo]:
        radio += fraccion * lado
        cobertura = np.clip(radio - dist + 0.5, 0.0, 1.0) * (~cuerpo | (alfa < 1.0))
        capas.append((cobertura.astype(np.float32), _hex_rgb(hexa).astype(np.float32) / 255.0))
    # De la capa más externa a la más interna, y la imagen encima de todo.
    rgb = np.zeros(alfa.shape + (3,), np.float32)
    acum = np.zeros_like(alfa)
    for cobertura, col in reversed(capas):
        nuevo = cobertura + acum * (1 - cobertura)
        rgb = np.where(nuevo[..., None] > 0, (col * cobertura[..., None] + rgb * (acum * (1 - cobertura))[..., None]) / np.maximum(nuevo, 1e-6)[..., None], rgb)
        acum = nuevo
    # La imagen (premultiplicada) sobre el borde.
    frente = a[..., :3] * alfa[..., None]
    total = alfa + acum * (1 - alfa)
    rgb_final = (frente + rgb * (acum * (1 - alfa))[..., None]) / np.maximum(total, 1e-6)[..., None]
    salida = np.dstack([np.clip(rgb_final, 0, 1), np.clip(total, 0, 1)])
    return Image.fromarray(np.round(salida * 255).astype(np.uint8), "RGBA")


# ---------------------------------------------------------------------------
# Encuadre y exportación
# ---------------------------------------------------------------------------
def planificar(poses: dict, extra: float = 0.0) -> float:
    """Factor global (<= 1) para que arcos, destellos y alas quepan con margen en todas las poses."""
    k = 1.0
    margen = MARGEN + extra  # `extra`: lo que ocupa el borde por fuera de la silueta
    for datos in poses.values():
        s = ALTO_CUERPO / datos["medida"]["alto"]
        ys, xs = np.where(datos["rgba"][..., 3] > 127)
        m = datos["medida"]
        extremos = (
            ((m["cx"] - xs.min()) * s, 0.5 - margen),  # izquierda
            ((xs.max() + 1 - m["cx"]) * s, 0.5 - margen),  # derecha
            ((m["y1"] + 1 - ys.min()) * s, SUELO - margen),  # arriba
        )
        for largo, disponible in extremos:
            if largo > disponible:
                k = min(k, disponible / largo)
        abajo = (ys.max() + 1 - (m["y1"] + 1)) * s
        if abajo > 1.0 - margen - SUELO:
            k = min(k, (1.0 - margen - SUELO) / abajo)
    return k


def encuadrar(rgba: np.ndarray, medida: dict, escala: float, lienzo: int) -> Image.Image:
    """Pone el recorte en un lienzo cuadrado: torso en x = 0.5 y pies en y = SUELO."""
    img = Image.fromarray(rgba, "RGBA").convert("RGBa")  # premultiplicado: sin halos al remuestrear
    ancho = max(1, round(img.width * escala * lienzo))
    alto = max(1, round(img.height * escala * lienzo))
    img = img.resize((ancho, alto), Image.LANCZOS).convert("RGBA")
    salida = Image.new("RGBA", (lienzo, lienzo), (0, 0, 0, 0))
    px = round(lienzo * 0.5 - medida["cx"] * escala * lienzo)
    py = round(lienzo * SUELO - (medida["y1"] + 1) * escala * lienzo)
    salida.paste(img, (px, py))  # lienzo vacío: se copia RGBA tal cual (admite desplazamientos negativos)
    return salida


def transformar_ojos(ojos: list[dict], medida: dict, escala: float) -> list[dict]:
    return [
        {
            "cx": round(0.5 + (o["cx"] - medida["cx"]) * escala, 4),
            "cy": round(SUELO + (o["cy"] - (medida["y1"] + 1)) * escala, 4),
            "rx": round(o["rx"] * escala, 4),
            "ry": round(o["ry"] * escala, 4),
        }
        for o in ojos
    ]


def cargar_pose(carpeta: Path, pose: str) -> np.ndarray:
    for ext in EXTENSIONES:
        ruta = carpeta / f"{pose}{ext}"
        if ruta.is_file():
            return np.asarray(Image.open(ruta).convert("RGB"))
    raise FileNotFoundError(f"falta {pose}.(png|jpg) en {carpeta}")


def procesar(entrada: Path, salida: Path, config: Path | dict | None = None, base: int = BASE_PX, hoja: Path | None = None,
             bufanda: str = BUFANDA_DEFECTO, borde: str = BORDE_DEFECTO, puntas: str = PUNTAS_DEFECTO,
             recolor: bool = True):
    """Procesa las 4 poses. `config`: ruta a config.json (o su dict). `recolor=False` deja los colores del arte."""
    if borde not in BORDE_MODOS:
        raise ValueError(f"borde debe ser uno de {BORDE_MODOS}")
    config = config if isinstance(config, dict) else leer_config(config)
    poses = {}
    for pose in POSES:
        rgb = cargar_pose(entrada, pose)
        rgba, _ = quitar_fondo(rgb)
        rgba = quitar_ruido(rgba)
        if recolor:
            poligono = config.get("bufanda", {}).get(pose, {}).get("poligono")
            rgba = recolorear(rgb, rgba, bufanda, puntas, poligono)
        cuerpo = componente_principal(rgba)
        medida = medir_cuerpo(cuerpo)
        ojos = leer_ojos_manuales(config, pose, rgb.shape[1], rgb.shape[0])
        origen = "manual" if ojos is not None else "auto"
        if ojos is None:
            ojos = detectar_ojos(rgb, rgba, cuerpo, medida)
        poses[pose] = {"rgba": rgba, "medida": medida, "ojos": ojos, "origen_ojos": origen}

    k = planificar(poses, ancho_borde(borde))
    salida.mkdir(parents=True, exist_ok=True)
    meta = {"version": 1, "lienzo": base, "suelo": SUELO, "centro": 0.5, "altoCuerpo": round(ALTO_CUERPO * k, 4), "poses": {}}
    imagenes = {}
    informe = []
    for pose, datos in poses.items():
        escala = ALTO_CUERPO * k / datos["medida"]["alto"]  # fracción de lienzo por píxel origen
        ojos = datos["ojos"]
        claro, borde_parpado = color_parpado(datos["rgba"], ojos, "#6E7F2E" if recolor else "#8DB82B") if ojos else (None, None)
        entrada_meta = {"ojos": transformar_ojos(ojos, datos["medida"], escala)}
        if ojos:
            entrada_meta.update({"parpado": claro, "parpadoBorde": borde_parpado})
        meta["poses"][pose] = entrada_meta
        for sufijo, mult in DENSIDADES:
            img = agregar_borde(encuadrar(datos["rgba"], datos["medida"], escala, base * mult), borde)
            ruta = salida / f"gesti_{pose}{sufijo}.png"
            img.save(ruta, optimize=True)
            informe.append((ruta, ruta.stat().st_size, img.size))
            if mult == 3:
                imagenes[pose] = img
        informe.append((f"  ojos[{pose}] ({datos['origen_ojos']})", len(ojos), None))
    (salida / "gesti_meta.json").write_text(json.dumps(meta, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    if hoja:
        hoja_de_prueba(imagenes, meta, hoja)
    return meta, informe


# ---------------------------------------------------------------------------
# Hoja de prueba: claro, oscuro, ojos detectados y párpados cerrados
# ---------------------------------------------------------------------------
def hoja_de_prueba(imagenes: dict, meta: dict, ruta: Path, celda: int = 360):
    filas = [("claro", (250, 246, 252)), ("oscuro", (28, 22, 40)), ("ojos", (250, 246, 252)), ("parpados", (250, 246, 252))]
    hoja = Image.new("RGB", (celda * len(POSES), celda * len(filas)))
    for f, (modo, fondo) in enumerate(filas):
        for c, pose in enumerate(POSES):
            img = imagenes[pose].resize((celda, celda), Image.LANCZOS)
            casilla = Image.new("RGBA", (celda, celda), fondo + (255,))
            casilla.alpha_composite(img)
            dib = ImageDraw.Draw(casilla)
            for o in meta["poses"][pose]["ojos"]:
                if modo == "ojos":
                    dib.ellipse([(o["cx"] - o["rx"]) * celda, (o["cy"] - o["ry"]) * celda,
                                 (o["cx"] + o["rx"]) * celda, (o["cy"] + o["ry"]) * celda], outline=(255, 0, 0), width=2)
                if modo == "parpados":
                    g = PARPADO_ESCALA
                    caja = [(o["cx"] - o["rx"] * g) * celda, (o["cy"] - o["ry"] * g) * celda,
                            (o["cx"] + o["rx"] * g) * celda, (o["cy"] + o["ry"] * g) * celda]
                    dib.ellipse(caja, fill=meta["poses"][pose]["parpado"], outline=meta["poses"][pose]["parpadoBorde"], width=2)
            hoja.paste(casilla.convert("RGB"), (c * celda, f * celda))
    ruta.parent.mkdir(parents=True, exist_ok=True)
    hoja.save(ruta)


# ---------------------------------------------------------------------------
# Autoprueba: círculo de color con un ojo blanco interior sobre fondo blanco
# ---------------------------------------------------------------------------
def imagen_sintetica(n: int = 200) -> np.ndarray:
    """Dibujada a 4x y reducida, para que el borde tenga antialias como un raster real."""
    k = 4
    img = Image.new("RGB", (n * k, n * k), (255, 255, 255))
    d = ImageDraw.Draw(img)
    d.ellipse([40 * k, 40 * k, 160 * k, 160 * k], fill=(120, 190, 40))  # cuerpo verde lima
    d.ellipse([75 * k, 55 * k, 105 * k, 85 * k], fill=(255, 255, 255))  # esclerótica blanca interior
    d.ellipse([84 * k, 63 * k, 98 * k, 77 * k], fill=(110, 60, 20))  # iris marrón
    return np.asarray(img.resize((n, n), Image.LANCZOS))


def autoprueba() -> None:
    rgb = imagen_sintetica()
    rgba, fondo = quitar_fondo(rgb)
    assert rgba[2, 2, 3] == 0, "el fondo exterior debe quedar transparente"
    assert rgba[100, 100 - 20, 3] == 255 and rgba[70, 100, 3] == 255, "el cuerpo debe quedar opaco"
    assert rgba[70, 78, 3] == 255 and tuple(rgba[70, 78, :3]) == (255, 255, 255), "el blanco interior se conserva"
    assert not fondo[70, 78], "el ojo no es fondo"
    borde = rgba[(rgba[..., 3] > 0) & (rgba[..., 3] < 255)]
    assert len(borde) > 0, "el borde debe tener alfa suave"
    # Sin halo blanco: el color de los píxeles de borde debe seguir siendo verde.
    assert (borde[:, 1] > borde[:, 0]).all(), "el borde no debe quedar blanquecino"
    cuerpo = componente_principal(rgba)
    medida = medir_cuerpo(cuerpo)
    ojos = detectar_ojos(rgb, rgba, cuerpo, medida)
    assert len(ojos) == 1 and abs(ojos[0]["cx"] - 90) < 2 and abs(ojos[0]["cy"] - 70) < 2, f"ojo no detectado: {ojos}"
    print("autoprueba OK")


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("entrada", nargs="?", type=Path, help="carpeta con saluda, senala, celebra y piensa")
    ap.add_argument("--salida", type=Path, default=SALIDA_POR_DEFECTO, help="carpeta de salida (por defecto assets/mascota)")
    ap.add_argument("--config", "--ojos", dest="config", type=Path, default=CONFIG_POR_DEFECTO,
                    help="config.json con ojos manuales y polígonos de la bufanda (opcional; --ojos es el nombre antiguo)")
    ap.add_argument("--bufanda", choices=BUFANDA_MODOS, default=BUFANDA_DEFECTO, help="bufanda: violeta de marca, dorada de marca u original del arte")
    ap.add_argument("--borde", choices=BORDE_MODOS, default=BORDE_DEFECTO, help="contorno tipo sticker alrededor de la silueta")
    ap.add_argument("--puntas", choices=PUNTAS_MODOS, default=PUNTAS_DEFECTO, help="puntas de las alas: doradas (toque de marca) o azul claro")
    ap.add_argument("--sin-recolor", action="store_true", help="no recolorear: deja el verde lima y el morado del arte original")
    ap.add_argument("--base", type=int, default=BASE_PX, help="tamaño 1x en px (por defecto 160, como los PNG actuales)")
    ap.add_argument("--hoja", type=Path, help="escribe una hoja de prueba (claro, oscuro, ojos y párpados)")
    ap.add_argument("--autoprueba", action="store_true", help="prueba con una imagen sintética y sale")
    args = ap.parse_args(argv)
    if args.autoprueba:
        autoprueba()
        return 0
    if not args.entrada:
        ap.error("falta la carpeta de entrada")
    meta, informe = procesar(args.entrada, args.salida, args.config, args.base, args.hoja,
                              args.bufanda, args.borde, args.puntas, not args.sin_recolor)
    total = 0
    for ruta, dato, tam in informe:
        if tam:
            total += dato
            print(f"{ruta}  {tam[0]}x{tam[1]}  {dato / 1024:.1f} KB")
        else:
            print(f"{ruta}: {dato}")
    print(f"total PNG: {total / 1024:.1f} KB  | meta: {args.salida / 'gesti_meta.json'}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
