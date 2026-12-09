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
  3. Detecta los ojos (o lee assets/mascota/src/ojos.json si existe) y muestrea
     el color de párpado. Todo va a gesti_meta.json en coordenadas 0..1.

Dependencias (no son del proyecto; se instalan solo para correr esto):
    pip install pillow numpy scipy

Uso:
    python3 scripts/mascota/procesar_ilustrada.py <carpeta_entrada> [--hoja hoja.png]
    python3 scripts/mascota/procesar_ilustrada.py <carpeta_entrada> --salida /tmp/prueba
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
OJOS_POR_DEFECTO = SALIDA_POR_DEFECTO / "src" / "ojos.json"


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


def leer_ojos_manuales(ruta: Path | None, pose: str, ancho: int, alto: int):
    """ojos.json: {pose: [{cx, cy, rx, ry}]} en 0..1 de la imagen origen. None = detectar."""
    if not ruta or not ruta.is_file():
        return None
    datos = json.loads(ruta.read_text(encoding="utf-8"))
    if pose not in datos:
        return None
    return [{"cx": o["cx"] * ancho, "cy": o["cy"] * alto, "rx": o["rx"] * ancho, "ry": o["ry"] * alto}
            for o in datos[pose]]


def color_parpado(rgba: np.ndarray, ojos: list[dict]) -> tuple[str, str]:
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
        return "#8DB82B", "#6D9020"  # verde lima de la cabeza si no hay muestra suficiente
    mediana = np.median(muestras, axis=0)
    return _hex(mediana), _hex(mediana * 0.78)


def _hex(c) -> str:
    r, g, b = (int(round(float(v))) for v in c)
    return f"#{r:02X}{g:02X}{b:02X}"


# ---------------------------------------------------------------------------
# Encuadre y exportación
# ---------------------------------------------------------------------------
def planificar(poses: dict) -> float:
    """Factor global (<= 1) para que arcos, destellos y alas quepan con margen en todas las poses."""
    k = 1.0
    for datos in poses.values():
        s = ALTO_CUERPO / datos["medida"]["alto"]
        ys, xs = np.where(datos["rgba"][..., 3] > 127)
        m = datos["medida"]
        extremos = (
            ((m["cx"] - xs.min()) * s, 0.5 - MARGEN),  # izquierda
            ((xs.max() + 1 - m["cx"]) * s, 0.5 - MARGEN),  # derecha
            ((m["y1"] + 1 - ys.min()) * s, SUELO - MARGEN),  # arriba
        )
        for largo, disponible in extremos:
            if largo > disponible:
                k = min(k, disponible / largo)
        abajo = (ys.max() + 1 - (m["y1"] + 1)) * s
        if abajo > 1.0 - MARGEN - SUELO:
            k = min(k, (1.0 - MARGEN - SUELO) / abajo)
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


def procesar(entrada: Path, salida: Path, ojos_json: Path | None = None, base: int = BASE_PX, hoja: Path | None = None):
    poses = {}
    for pose in POSES:
        rgb = cargar_pose(entrada, pose)
        rgba, _ = quitar_fondo(rgb)
        rgba = quitar_ruido(rgba)
        cuerpo = componente_principal(rgba)
        medida = medir_cuerpo(cuerpo)
        ojos = leer_ojos_manuales(ojos_json, pose, rgb.shape[1], rgb.shape[0])
        origen = "manual" if ojos is not None else "auto"
        if ojos is None:
            ojos = detectar_ojos(rgb, rgba, cuerpo, medida)
        poses[pose] = {"rgba": rgba, "medida": medida, "ojos": ojos, "origen_ojos": origen}

    k = planificar(poses)
    salida.mkdir(parents=True, exist_ok=True)
    meta = {"version": 1, "lienzo": base, "suelo": SUELO, "centro": 0.5, "altoCuerpo": round(ALTO_CUERPO * k, 4), "poses": {}}
    imagenes = {}
    informe = []
    for pose, datos in poses.items():
        escala = ALTO_CUERPO * k / datos["medida"]["alto"]  # fracción de lienzo por píxel origen
        ojos = datos["ojos"]
        claro, borde = color_parpado(datos["rgba"], ojos) if ojos else (None, None)
        entrada_meta = {"ojos": transformar_ojos(ojos, datos["medida"], escala)}
        if ojos:
            entrada_meta.update({"parpado": claro, "parpadoBorde": borde})
        meta["poses"][pose] = entrada_meta
        for sufijo, mult in DENSIDADES:
            img = encuadrar(datos["rgba"], datos["medida"], escala, base * mult)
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
    ap.add_argument("--ojos", type=Path, default=OJOS_POR_DEFECTO, help="ojos.json con ojos manuales (opcional)")
    ap.add_argument("--base", type=int, default=BASE_PX, help="tamaño 1x en px (por defecto 160, como los PNG actuales)")
    ap.add_argument("--hoja", type=Path, help="escribe una hoja de prueba (claro, oscuro, ojos y párpados)")
    ap.add_argument("--autoprueba", action="store_true", help="prueba con una imagen sintética y sale")
    args = ap.parse_args(argv)
    if args.autoprueba:
        autoprueba()
        return 0
    if not args.entrada:
        ap.error("falta la carpeta de entrada")
    meta, informe = procesar(args.entrada, args.salida, args.ojos, args.base, args.hoja)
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
