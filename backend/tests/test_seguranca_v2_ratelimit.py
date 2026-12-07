"""Regressão da V2 (freio de força bruta em três frentes)."""
import os

import pytest
from fastapi.testclient import TestClient

from conftest import SENHA, entrar
from app.security import ip_cliente, limite_login


def _erro(client, email, xff=None):
    h = {"X-Forwarded-For": xff} if xff else {}
    return client.post("/auth/login", json={"email": email, "senha": "senha-errada-123"}, headers=h)


def test_spraying_mesmo_ip_varias_contas_e_barrado(client):
    """H4: uma senha testada em muitas contas do mesmo IP trava no limite por IP (antes: sem teto)."""
    for i in range(50):
        _erro(client, f"alvo{i}@consultorio.com")
    r = _erro(client, "mais-um@consultorio.com")
    assert r.status_code == 429


def test_forca_bruta_na_conta_girando_xff_ainda_trava(monkeypatch):
    """H5: atacante gira o X-Forwarded-For para fugir do limite por e-mail+IP; o limite por e-mail segura."""
    monkeypatch.setenv("CONFIAR_PROXY", "true")
    from app.config import settings
    settings.cache_clear()
    limite_login.reset()
    c = TestClient(__import__("app.main", fromlist=["app"]).app)
    entrar(c)  # cria a dentista
    bloqueios = 0
    for i in range(20):
        if _erro(c, "ana@consultorio.com", xff=f"203.0.113.{i}").status_code == 429:
            bloqueios += 1
    assert bloqueios > 0  # girar o IP não dá tentativas infinitas na mesma conta
    settings.cache_clear()


def test_ip_cliente_ignora_xff_forjado_pelo_cliente():
    class Req:
        headers = {"x-forwarded-for": "1.2.3.4, 198.51.100.9"}  # 1.2.3.4 = injetado; 198.51.100.9 = posto pelo proxy

        class client:
            host = "10.0.0.1"
    # Com proxy confiável: usa o último (real), não o injetado à esquerda.
    assert ip_cliente(Req(), True) == "198.51.100.9"
    # Sem proxy: ignora o cabeçalho forjável e usa o endereço da conexão.
    assert ip_cliente(Req(), False) == "10.0.0.1"


def test_limite_direcionado_ainda_trava_em_5(client, auth):
    for _ in range(5):
        _erro(client, "ana@consultorio.com")
    assert client.post("/auth/login", json={"email": "ana@consultorio.com", "senha": SENHA}).status_code == 429
