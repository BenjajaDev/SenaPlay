#!/usr/bin/env python3
"""Genera el QR de /participa y la lámina imprimible (A5 vertical, 300 dpi).

Salidas (por defecto en docs/feria/):
  qr_participa.png          solo el QR, cuadrado, con zona de silencio.
  qr_participa_lamina.png   lámina A5 lista para imprimir.

Uso:
  python3 scripts/feria/generar_qr.py                       # vista previa de la rama
  python3 scripts/feria/generar_qr.py --url https://senaplay.cl/participa   # producción

Dependencias (solo para este script, no son del portal ni de la app):
  pip install qrcode pillow          # opcional: opencv-python-headless para verificar

Se eligió Python porque el repo no trae ninguna librería de QR ni de composición
de imágenes en Node; Pillow ya se usa en scripts/generateAppIcons.py.
"""
from __future__ import annotations

import argparse
import sys
import textwrap
from pathlib import Path

import qrcode
from qrcode.constants import ERROR_CORRECT_Q
from PIL import Image, ImageDraw, ImageFont

RAIZ = Path(__file__).resolve().parents[2]
URL_POR_DEFECTO = "https://gestilingo-dev.senaplay.pages.dev/participa"

# Paleta de marca (web/src/styles/tokens.generated.css, tema claro).
MORADO = (143, 30, 174)
TEXTO = (43, 23, 51)
FONDO = (255, 255, 255)
SUAVE = (244, 232, 250)

A5 = (1748, 2480)  # 148 x 210 mm a 300 dpi
TITULO = "¿Quieres ayudar a que más personas practiquen Lengua de Señas Chilena?"
TEXTO_CORTO = "Escanea el código y déjanos tu contacto para invitarte a una futura sesión de grabación de señas."
AVISO = "Solo dejamos tu contacto. No grabamos nada hoy."

FUENTES = {
    "bold": ("700Bold/Poppins_700Bold.ttf", "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"),
    "semi": ("600SemiBold/Poppins_600SemiBold.ttf", "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"),
    "regular": ("400Regular/Poppins_400Regular.ttf", "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"),
}


def fuente(peso: str, tam: int) -> ImageFont.FreeTypeFont:
    """Poppins viene de @expo-google-fonts/poppins (dependencia de la app)."""
    poppins, respaldo = FUENTES[peso]
    for ruta in (RAIZ / "node_modules/@expo-google-fonts/poppins" / poppins, Path(respaldo)):
        if ruta.exists():
            if ruta.name.startswith("DejaVu"):
                print("Aviso: no se encontró Poppins (¿corriste pnpm install?); se usa DejaVu.", file=sys.stderr)
            return ImageFont.truetype(str(ruta), tam)
    raise SystemExit("No se encontró ninguna fuente TrueType (instala las dependencias de la app).")


def generar_qr(url: str, lado: int) -> Image.Image:
    qr = qrcode.QRCode(error_correction=ERROR_CORRECT_Q, box_size=10, border=4)
    qr.add_data(url)
    qr.make(fit=True)
    img = qr.make_image(fill_color="black", back_color="white").convert("RGB")
    return img.resize((lado, lado), Image.NEAREST)  # NEAREST: módulos nítidos al imprimir


def centrado(draw: ImageDraw.ImageDraw, y: int, texto: str, fnt, color) -> int:
    caja = draw.textbbox((0, 0), texto, font=fnt)
    draw.text(((A5[0] - (caja[2] - caja[0])) / 2 - caja[0], y), texto, font=fnt, fill=color)
    return y + (caja[3] - caja[1])


def parrafo(draw: ImageDraw.ImageDraw, y: int, texto: str, fnt, color, ancho_max: int, interlineado: int) -> int:
    """Ajusta por ancho real en píxeles, no por número de caracteres."""
    lineas: list[str] = []
    actual = ""
    for palabra in texto.split():
        prueba = f"{actual} {palabra}".strip()
        if draw.textlength(prueba, font=fnt) <= ancho_max:
            actual = prueba
        else:
            lineas.append(actual)
            actual = palabra
    lineas.append(actual)
    for linea in lineas:
        centrado(draw, y, linea, fnt, color)
        y += interlineado
    return y


def lamina(url: str, qr_img: Image.Image) -> Image.Image:
    ancho, alto = A5
    img = Image.new("RGB", A5, FONDO)
    d = ImageDraw.Draw(img)
    d.rectangle([0, 0, ancho, 36], fill=MORADO)

    logo = Image.open(RAIZ / "assets/senaplay_logotipo_claro.png").convert("RGBA").resize((240, 240), Image.LANCZOS)
    mascara = Image.new("L", logo.size, 0)
    ImageDraw.Draw(mascara).rounded_rectangle([0, 0, 239, 239], radius=54, fill=255)
    img.paste(logo, ((ancho - 240) // 2, 100), mascara)

    y = parrafo(d, 400, TITULO, fuente("bold", 84), MORADO, 1420, 108)
    y = parrafo(d, y + 30, TEXTO_CORTO, fuente("regular", 46), TEXTO, 1300, 66)

    lado = 940
    x0, y0 = (ancho - lado) // 2, y + 60
    d.rounded_rectangle([x0 - 30, y0 - 30, x0 + lado + 30, y0 + lado + 30], radius=40, outline=MORADO, width=10, fill=FONDO)
    img.paste(qr_img.resize((lado, lado), Image.NEAREST), (x0, y0))

    y = y0 + lado + 80
    texto_url = url.replace("https://", "").replace("http://", "")
    tam = 52
    while d.textlength(texto_url, font=fuente("semi", tam)) > ancho - 200 and tam > 28:
        tam -= 2
    centrado(d, y, texto_url, fuente("semi", tam), TEXTO)

    caja_alto = 170
    y1 = alto - 110 - caja_alto
    d.rounded_rectangle([140, y1, ancho - 140, y1 + caja_alto], radius=36, fill=SUAVE, outline=MORADO, width=6)
    fnt_aviso = fuente("bold", 54)
    h = d.textbbox((0, 0), AVISO, font=fnt_aviso)
    centrado(d, y1 + (caja_alto - (h[3] - h[1])) // 2 - h[1], AVISO, fnt_aviso, TEXTO)
    return img


def verificar(ruta: Path, esperado: str) -> bool:
    try:
        import cv2
    except ImportError:
        print("Verificación omitida: instala opencv-python-headless para decodificar el QR.")
        return True
    leido, _, _ = cv2.QRCodeDetector().detectAndDecode(cv2.imread(str(ruta)))
    ok = leido == esperado
    print(f"  decodificado {ruta.name}: {leido!r} -> {'OK' if ok else 'NO COINCIDE'}")
    return ok


def main() -> int:
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("--url", default=URL_POR_DEFECTO, help=f"URL de la inscripción (por defecto {URL_POR_DEFECTO})")
    p.add_argument("--salida", default=str(RAIZ / "docs/feria"), help="carpeta de salida (por defecto docs/feria)")
    p.add_argument("--sin-verificar", action="store_true", help="no decodificar el resultado para comprobarlo")
    args = p.parse_args()
    if not args.url.startswith(("http://", "https://")):
        p.error("la URL debe empezar con https://")

    salida = Path(args.salida)
    salida.mkdir(parents=True, exist_ok=True)
    qr_solo = generar_qr(args.url, 1000)
    ruta_qr, ruta_lamina = salida / "qr_participa.png", salida / "qr_participa_lamina.png"
    qr_solo.save(ruta_qr, dpi=(300, 300))
    lamina(args.url, qr_solo).save(ruta_lamina, dpi=(300, 300))
    print(f"URL: {args.url}\n  {ruta_qr}\n  {ruta_lamina}")
    if args.sin_verificar:
        return 0
    return 0 if all(verificar(r, args.url) for r in (ruta_qr, ruta_lamina)) else 1


if __name__ == "__main__":
    sys.exit(main())
