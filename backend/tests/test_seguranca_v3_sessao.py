"""Regressão da V3 (revogação de sessão no servidor)."""
from conftest import SENHA, entrar


def test_logout_invalida_o_token_no_servidor(client):
    auth = entrar(client)
    assert client.get("/auth/eu", headers=auth).status_code == 200
    assert client.post("/auth/logout", headers=auth).status_code == 204
    # Antes: o mesmo token continuava valendo após "Sair". Agora é recusado.
    assert client.get("/auth/eu", headers=auth).status_code == 401
    assert client.get("/pacientes", headers=auth).status_code == 401


def test_logout_derruba_tokens_de_outras_sessoes(client):
    a1 = entrar(client)  # "aparelho 1"
    r = client.post("/auth/login", json={"email": "ana@consultorio.com", "senha": SENHA})
    a2 = {"Authorization": f"Bearer {r.json()['token']}"}  # "aparelho 2"
    assert client.post("/auth/logout", headers=a1).status_code == 204
    # Token roubado/copiado de outra sessão também para de valer.
    assert client.get("/auth/eu", headers=a2).status_code == 401


def test_novo_login_apos_logout_funciona(client):
    auth = entrar(client)
    client.post("/auth/logout", headers=auth)
    r = client.post("/auth/login", json={"email": "ana@consultorio.com", "senha": SENHA})
    assert r.status_code == 200
    novo = {"Authorization": f"Bearer {r.json()['token']}"}
    assert client.get("/auth/eu", headers=novo).status_code == 200
