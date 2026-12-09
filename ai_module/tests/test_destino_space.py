"""Qué Space recibe cada despliegue: `pruebas` nunca puede caer en el de producción."""

import pytest

from despliegue.huggingface.subir_space import NOMBRE_SPACE_PRUEBAS, resolver_space


@pytest.mark.parametrize("configurado, esperado_prod, esperado_pruebas", [
    ("senaplay-ia", "yo/senaplay-ia", f"yo/{NOMBRE_SPACE_PRUEBAS}"),
    ("equipo/ia-real", "equipo/ia-real", f"equipo/{NOMBRE_SPACE_PRUEBAS}"),
])
def test_resuelve_el_space_segun_el_destino(configurado, esperado_prod, esperado_pruebas):
    assert resolver_space("produccion", configurado, "yo") == esperado_prod
    assert resolver_space("pruebas", configurado, "yo") == esperado_pruebas


def test_el_nombre_de_pruebas_es_el_acordado():
    assert NOMBRE_SPACE_PRUEBAS == "senaplay-ia-pruebas"


@pytest.mark.parametrize("destino", ["", "prod", "Produccion", "pruebas; rm -rf /", "../x"])
def test_un_destino_invalido_se_rechaza(destino):
    with pytest.raises(SystemExit):
        resolver_space(destino, "senaplay-ia", "yo")
