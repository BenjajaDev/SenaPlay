"""
Publica el servidor de IA (ai_module/) en un Hugging Face Space con SDK Docker.

Copia a una carpeta temporal SOLO lo que el servidor usa en producción
(paquetes de Python, config, modelos, Dockerfile) más el README con la cabecera del Space,
y la sube en un único commit. Los archivos de esos tipos que ya no existen en
el repo se borran del Space, para que quede igual a `main`.

Lo corre el workflow .github/workflows/desplegar-ia.yml en cada push a main.
También se puede correr a mano:

    pip install huggingface_hub
    HF_TOKEN=hf_xxx python ai_module/despliegue/huggingface/subir_space.py   # Space "senaplay-ia" del dueño del token
"""

import argparse
import glob
import os
import shutil
import tempfile

# Space de pruebas: mismo dueño que el de producción, para probar una rama en el celular sin
# tocar lo que usa la gente (docs/05-despliegue.md, «Space de pruebas»).
NOMBRE_SPACE_PRUEBAS = "senaplay-ia-pruebas"
DESTINOS = ("produccion", "pruebas")

DIR_AI = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
README_SPACE = os.path.join(os.path.dirname(os.path.abspath(__file__)), "README.md")

# Paquetes que el servidor importa (también los imports perezosos: `model.predict`
# desde inferencia/modelos.py, `scripts.dataset_config_utils` para la TCN legada y
# `models.tcn/lstm/gru` por nombre desde models/factory.py). Se suben completos:
# `<paquete>/**/*.py`. training/, data/, tests/ y despliegue/ quedan fuera
# (tests/test_importaciones.py documenta qué no debe entrar al servidor).
PAQUETES = ["inferencia", "preprocessing", "models", "model", "common", "scripts"]

# Archivos que no son código y que el servidor lee al arrancar o al clasificar.
DATOS = [
    "Dockerfile",
    ".dockerignore",
    "requirements-server.txt",
    "server.py",
    "signs_reference.json",
    "config/dataset_config.yaml",
    "models_saved/estatico.pkl",
    "models_saved/dinamico.pt",
    "models_saved/dinamico.meta.json",
    "models_saved/dinamico.onnx",
    "data/models/dinamico_tcn.pt",
    "data/models/dinamico_tcn.onnx",
    "data/models/dinamico_tcn.meta.json",
    "models_mediapipe/*.task",
]

# Lo que se borra del Space si ya no está en la subida (no toca .gitattributes).
TIPOS_SINCRONIZADOS = ["*.py", "*.yaml", "*.json", "*.txt", "*.pkl", "*.pt", "*.onnx", "*.task",
                       "Dockerfile", ".dockerignore"]


def preparar(destino: str) -> list[str]:
    """Copia a `destino` los paquetes y datos del servidor; devuelve sus rutas relativas."""
    copiados: list[str] = []
    patrones = [f"{paquete}/**/*.py" for paquete in PAQUETES] + DATOS
    for patron in patrones:
        coincidencias = glob.glob(os.path.join(DIR_AI, patron), recursive=True)
        if not coincidencias:
            raise SystemExit(f"Falta {patron} en ai_module/ — ¿está commiteado?")
        for origen in coincidencias:
            relativo = os.path.relpath(origen, DIR_AI)
            os.makedirs(os.path.dirname(os.path.join(destino, relativo)), exist_ok=True)
            shutil.copy2(origen, os.path.join(destino, relativo))
            copiados.append(relativo.replace(os.sep, "/"))
    shutil.copy2(README_SPACE, os.path.join(destino, "README.md"))
    return copiados


def resolver_space(destino: str, space_produccion: str, usuario: str) -> str:
    """
    Nombre completo (`dueño/nombre`) del Space al que se publica.

    `produccion` es el configurado (HF_SPACE o `senaplay-ia`); `pruebas` es
    `senaplay-ia-pruebas` del MISMO dueño. Sin dueño explícito en HF_SPACE, el dueño
    es `usuario` (el del token). Nunca devuelve el de producción para `pruebas`.
    """
    if destino not in DESTINOS:
        raise SystemExit(f"Destino no válido: {destino!r}. Usa uno de: {', '.join(DESTINOS)}.")
    dueno, _, nombre = space_produccion.rpartition("/")
    dueno = dueno or usuario
    if destino == "pruebas":
        nombre = NOMBRE_SPACE_PRUEBAS
    return f"{dueno}/{nombre}"


def main(space: str, mensaje: str, destino: str = "produccion") -> None:
    from huggingface_hub import HfApi  # acá y no arriba: preparar() se prueba sin él

    token = os.environ.get("HF_TOKEN")
    if not token:
        raise SystemExit("Falta la variable HF_TOKEN (token de Hugging Face con permiso de escritura).")

    api = HfApi(token=token)
    # Sin dueño en el nombre, sale del token.
    usuario = api.whoami()["name"] if "/" not in space else ""
    space = resolver_space(destino, space, usuario)
    api.create_repo(space, repo_type="space", space_sdk="docker", exist_ok=True)

    with tempfile.TemporaryDirectory() as tmp:
        copiados = preparar(tmp)
        api.upload_folder(
            repo_id=space,
            repo_type="space",
            folder_path=tmp,
            commit_message=(mensaje.strip().splitlines() or ["Despliegue"])[0][:200],
            delete_patterns=TIPOS_SINCRONIZADOS,
        )

    # El subdominio del Space: usuario-nombre en minúsculas, "_" y "." → "-".
    subdominio = space.replace("/", "-").replace("_", "-").replace(".", "-").lower()
    print(f"[Space] {len(copiados)} archivos publicados en https://huggingface.co/spaces/{space}")
    print(f"[Space] URL del servidor (EXPO_PUBLIC_AI_SERVER_URL): https://{subdominio}.hf.space")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Publica ai_module/ en un Hugging Face Space")
    parser.add_argument("--space", default=os.environ.get("HF_SPACE") or "senaplay-ia",
                        help="nombre del Space, o usuario/nombre (o variable HF_SPACE)")
    parser.add_argument("--destino", choices=DESTINOS,
                        default=os.environ.get("DESTINO_SPACE") or "produccion",
                        help="produccion (HF_SPACE / senaplay-ia) o pruebas (senaplay-ia-pruebas)")
    parser.add_argument("--mensaje", default=os.environ.get("MENSAJE_COMMIT", "Despliegue desde GitHub"))
    args = parser.parse_args()
    main(args.space, args.mensaje, args.destino)
