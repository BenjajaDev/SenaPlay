"""Ajustes del servidor (inferencia/ajustes.py): valores por defecto, entorno y errores."""

import importlib.util
import shutil

import pytest
from fastapi.testclient import TestClient

import server
from inferencia.ajustes import DIR_MODULO, AjustesInvalidos, cargar_ajustes


@pytest.fixture(autouse=True)
def _entorno_limpio(monkeypatch):
    for variable in ("MODELO_DINAMICO", "MOTOR_INFERENCIA", "HILOS_ONNX", "RUTA_MODELO_TCN", "RUTA_MODELO_EXPORTADO",
                     "RUTA_MODELO_ESTATICO", "PRECARGAR_MODELOS", "MAX_CUADROS_VIDEO", "RESERVA_DETECTORES"):
        monkeypatch.delenv(variable, raising=False)


def test_por_defecto_sirve_la_tcn_legada():
    ajustes = cargar_ajustes()
    assert ajustes.modelo_dinamico == "tcn"
    assert ajustes.ruta_modelo_dinamico == DIR_MODULO / "data" / "models" / "dinamico_tcn.pt"
    assert ajustes.max_cuadros_tramo == 120 and ajustes.max_cuadros_video == 300
    assert ajustes.precargar_modelos is False
    assert ajustes.motor_inferencia == "torch" and ajustes.hilos_onnx == 1
    assert ajustes.reserva_detectores == 2


@pytest.mark.parametrize("valor", ["exportado", "lstm"])
def test_lee_el_entorno(monkeypatch, valor):
    monkeypatch.setenv("MODELO_DINAMICO", valor)
    monkeypatch.setenv("MAX_CUADROS_VIDEO", "150")
    monkeypatch.setenv("PRECARGAR_MODELOS", "1")
    ajustes = cargar_ajustes()
    assert ajustes.ruta_modelo_dinamico == DIR_MODULO / "models_saved" / "dinamico.pt"
    assert ajustes.max_cuadros_video == 150 and ajustes.precargar_modelos is True


@pytest.mark.parametrize("valor", ["xyz", "TCN", "Lstm", ""])
def test_modelo_dinamico_invalido(monkeypatch, valor):
    monkeypatch.setenv("MODELO_DINAMICO", valor)
    with pytest.raises(AjustesInvalidos) as error:
        cargar_ajustes()
    assert "MODELO_DINAMICO" in str(error.value) and "'tcn', 'exportado' o 'lstm'" in str(error.value)


def test_archivo_inexistente_nombra_la_variable(tmp_path):
    with pytest.raises(AjustesInvalidos, match="RUTA_MODELO_TCN: no existe el archivo"):
        cargar_ajustes(ruta_modelo_tcn=tmp_path / "no_existe.pt")


@pytest.mark.parametrize("valor", ["exportado", "lstm"])
def test_con_exportado_no_se_exige_la_tcn(tmp_path, valor):
    ajustes = cargar_ajustes(modelo_dinamico=valor, ruta_modelo_tcn=tmp_path / "no_existe.pt")
    assert ajustes.modelo_dinamico == valor


def test_con_tcn_no_se_exige_el_exportado(tmp_path):
    assert cargar_ajustes(ruta_modelo_exportado=tmp_path / "no_existe.pt").modelo_dinamico == "tcn"


@pytest.mark.parametrize("valor", ["exportado", "lstm"])
def test_exportado_inexistente_nombra_la_variable(tmp_path, valor):
    with pytest.raises(AjustesInvalidos, match="RUTA_MODELO_EXPORTADO: no existe el archivo"):
        cargar_ajustes(modelo_dinamico=valor, ruta_modelo_exportado=tmp_path / "no_existe.pt")


def test_sin_modelo_estatico_no_arranca(tmp_path):
    with pytest.raises(AjustesInvalidos, match="RUTA_MODELO_ESTATICO"):
        cargar_ajustes(ruta_modelo_estatico=tmp_path / "no_existe.pkl")


def test_rutas_relativas_desde_ai_module(monkeypatch, tmp_path):
    monkeypatch.chdir(tmp_path)  # lanzar uvicorn desde otra carpeta no cambia nada
    monkeypatch.setenv("RUTA_MODELO_TCN", "data/models/dinamico_tcn.pt")
    assert cargar_ajustes().ruta_modelo_tcn == DIR_MODULO / "data" / "models" / "dinamico_tcn.pt"


@pytest.mark.parametrize("campo,valor", [("max_cuadros_video", 0), ("max_bytes_cuadro", -1),
                                         ("max_cuadros_tramo", "abc")])
def test_limites_invalidos(campo, valor):
    with pytest.raises(AjustesInvalidos, match=campo.upper()):
        cargar_ajustes(**{campo: valor})


def test_limites_incoherentes():
    with pytest.raises(AjustesInvalidos, match="MAX_BYTES_VIDEO"):
        cargar_ajustes(max_bytes_video=9 * 1024 * 1024, max_bytes_cuerpo_video=9 * 1024 * 1024)
    with pytest.raises(AjustesInvalidos, match="MAX_BYTES_CUADRO"):
        cargar_ajustes(max_bytes_cuadro=2048, max_bytes_cuerpo_frames=1024)


def test_el_servidor_no_arranca_con_ajustes_invalidos(monkeypatch):
    monkeypatch.setenv("MODELO_DINAMICO", "xyz")
    with pytest.raises(AjustesInvalidos):
        with TestClient(server.crear_app()):
            pass


def test_el_servidor_arranca_con_los_ajustes_por_defecto():
    with TestClient(server.crear_app()) as cliente:
        estado = cliente.get("/").json()
    assert estado["modelo_dinamico_listo"] is True


# ── Motor de inferencia ──────────────────────────────────────────────────────

requiere_onnxruntime = pytest.mark.skipif(importlib.util.find_spec("onnxruntime") is None,
                                          reason="falta onnxruntime")


@requiere_onnxruntime
@pytest.mark.parametrize("modelo,esperado", [("tcn", "data/models/dinamico_tcn"),
                                              ("exportado", "models_saved/dinamico")])
def test_motor_onnx_lee_el_entorno_y_busca_el_onnx_junto_al_pt(monkeypatch, modelo, esperado):
    monkeypatch.setenv("MOTOR_INFERENCIA", "onnx")
    monkeypatch.setenv("HILOS_ONNX", "3")
    monkeypatch.setenv("MODELO_DINAMICO", modelo)
    ajustes = cargar_ajustes()
    assert ajustes.motor_inferencia == "onnx" and ajustes.hilos_onnx == 3
    assert ajustes.ruta_onnx_dinamico == DIR_MODULO / f"{esperado}.onnx"
    assert ajustes.ruta_meta_dinamico == DIR_MODULO / f"{esperado}.meta.json"


@pytest.mark.parametrize("valor", ["tensorrt", "ONNX", ""])
def test_motor_inferencia_invalido(monkeypatch, valor):
    monkeypatch.setenv("MOTOR_INFERENCIA", valor)
    with pytest.raises(AjustesInvalidos) as error:
        cargar_ajustes()
    assert "MOTOR_INFERENCIA" in str(error.value) and "'torch' o 'onnx'" in str(error.value)


@pytest.mark.parametrize("valor", ["0", "-2", "uno"])
def test_hilos_onnx_invalidos(monkeypatch, valor):
    monkeypatch.setenv("HILOS_ONNX", valor)
    with pytest.raises(AjustesInvalidos, match="HILOS_ONNX"):
        cargar_ajustes()


@requiere_onnxruntime
def test_con_onnx_no_se_exige_el_pt(tmp_path):
    for sufijo in (".onnx", ".meta.json"):
        shutil.copy2(DIR_MODULO / "models_saved" / f"dinamico{sufijo}", tmp_path / f"m{sufijo}")
    ajustes = cargar_ajustes(motor_inferencia="onnx", modelo_dinamico="exportado",
                             ruta_modelo_exportado=tmp_path / "m.pt")
    assert ajustes.ruta_onnx_dinamico == tmp_path / "m.onnx"


@requiere_onnxruntime
@pytest.mark.parametrize("sufijo", [".onnx", ".meta.json"])
def test_con_onnx_falta_un_archivo(tmp_path, sufijo):
    for extension in (".onnx", ".meta.json"):
        if extension != sufijo:
            shutil.copy2(DIR_MODULO / "models_saved" / f"dinamico{extension}", tmp_path / f"m{extension}")
    with pytest.raises(AjustesInvalidos, match=rf"RUTA_MODELO_EXPORTADO: no existe el archivo .*m{sufijo}"):
        cargar_ajustes(motor_inferencia="onnx", modelo_dinamico="exportado",
                       ruta_modelo_exportado=tmp_path / "m.pt")


def test_con_torch_se_exige_el_pt_aunque_exista_el_onnx(tmp_path):
    shutil.copy2(DIR_MODULO / "models_saved" / "dinamico.onnx", tmp_path / "m.onnx")
    with pytest.raises(AjustesInvalidos, match=r"RUTA_MODELO_EXPORTADO: no existe el archivo .*m\.pt"):
        cargar_ajustes(modelo_dinamico="exportado", ruta_modelo_exportado=tmp_path / "m.pt")


@pytest.mark.parametrize("motor,paquete", [("onnx", "onnxruntime"), ("torch", "torch")])
def test_falta_el_paquete_del_motor(monkeypatch, motor, paquete):
    buscar = importlib.util.find_spec
    monkeypatch.setattr(importlib.util, "find_spec",
                        lambda nombre, *args: None if nombre == paquete else buscar(nombre, *args))
    with pytest.raises(AjustesInvalidos, match=f"MOTOR_INFERENCIA={motor}: falta instalar el paquete {paquete}"):
        cargar_ajustes(motor_inferencia=motor)


@pytest.mark.parametrize("valor", [0, 1, 8])
def test_reserva_de_detectores_acepta_de_0_a_8(monkeypatch, valor):
    monkeypatch.setenv("RESERVA_DETECTORES", str(valor))
    assert cargar_ajustes().reserva_detectores == valor


@pytest.mark.parametrize("valor, limite", [("-1", "mayor o igual que 0"), ("9", "menor o igual que 8"),
                                           ("dos", "un número entero")])
def test_reserva_de_detectores_fuera_de_rango_nombra_la_variable(monkeypatch, valor, limite):
    monkeypatch.setenv("RESERVA_DETECTORES", valor)
    with pytest.raises(AjustesInvalidos, match=f"RESERVA_DETECTORES: debe ser {limite}"):
        cargar_ajustes()
