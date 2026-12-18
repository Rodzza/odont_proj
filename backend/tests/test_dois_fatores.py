"""Verificação em duas etapas (TOTP): ligar, entrar, recuperação, replay, freios e desligar."""
import time

import pyotp

from app import dois_fatores as f2
from app.security import criar_token

from conftest import SENHA, entrar

EMAIL = "ana@consultorio.com"


def _codigo(segredo: str, passos: int = 0) -> str:
    return pyotp.TOTP(segredo).at(int(time.time()) + passos * 30)


def _ligar(client, h):
    r = client.post("/auth/2fa/configurar", json={"senha": SENHA}, headers=h)
    assert r.status_code == 200, r.text
    cfg = r.json()
    assert cfg["qr"].startswith("data:image/svg+xml") and cfg["uri"].startswith("otpauth://totp/DentFlow")
    r = client.post("/auth/2fa/ativar", json={"codigo": _codigo(cfg["segredo"])}, headers=h)
    assert r.status_code == 200, r.text
    out = r.json()
    assert len(out["codigos"]) == 8
    return cfg["segredo"], out["codigos"], {"Authorization": f"Bearer {out['sessao']['token']}"}


def _login(client):
    return client.post("/auth/login", json={"email": EMAIL, "senha": SENHA})


def test_fluxo_completo(client):
    h = entrar(client)
    assert client.get("/auth/2fa", headers=h).json() == {"ativo": False, "codigos_restantes": 0}
    segredo, codigos, h2 = _ligar(client, h)

    # Ligar derruba as outras sessões (a antiga) e devolve uma nova que funciona
    assert client.get("/auth/eu", headers=h).status_code == 401
    assert client.get("/auth/2fa", headers=h2).json() == {"ativo": True, "codigos_restantes": 8}

    # Senha certa sozinha não entra: vem só o desafio
    r = _login(client)
    assert r.status_code == 200 and r.json()["precisa_2fa"] is True and "token" not in r.json()
    desafio = r.json()["desafio"]
    # O desafio não serve como sessão
    assert client.get("/auth/eu", headers={"Authorization": f"Bearer {desafio}"}).status_code == 401

    r = client.post("/auth/2fa/entrar", json={"desafio": desafio, "codigo": _codigo(segredo, 1)})
    assert r.status_code == 200, r.text
    assert client.get("/auth/eu", headers={"Authorization": f"Bearer {r.json()['token']}"}).status_code == 200


def test_codigo_nao_vale_duas_vezes(client):
    h = entrar(client)
    segredo = client.post("/auth/2fa/configurar", json={"senha": SENHA}, headers=h).json()["segredo"]
    usado = _codigo(segredo)
    assert client.post("/auth/2fa/ativar", json={"codigo": usado}, headers=h).status_code == 200
    desafio = _login(client).json()["desafio"]
    r = client.post("/auth/2fa/entrar", json={"desafio": desafio, "codigo": usado})
    assert r.status_code == 400  # mesmo código de novo: recusado (replay)
    assert client.post("/auth/2fa/entrar", json={"desafio": desafio, "codigo": _codigo(segredo, 1)}).status_code == 200


def test_codigo_de_recuperacao_uso_unico(client):
    h = entrar(client)
    _, codigos, h2 = _ligar(client, h)
    desafio = _login(client).json()["desafio"]
    assert client.post("/auth/2fa/entrar", json={"desafio": desafio, "codigo": codigos[0].upper()}).status_code == 200
    assert client.post("/auth/2fa/entrar", json={"desafio": desafio, "codigo": codigos[0]}).status_code == 400
    assert client.get("/auth/2fa", headers=h2).json()["codigos_restantes"] == 7


def test_freio_de_tentativas(client):
    h = entrar(client)
    segredo, _, _ = _ligar(client, h)
    desafio = _login(client).json()["desafio"]
    for _ in range(5):
        assert client.post("/auth/2fa/entrar", json={"desafio": desafio, "codigo": "000000"}).status_code == 400
    # Bloqueado mesmo com o código certo
    assert client.post("/auth/2fa/entrar", json={"desafio": desafio, "codigo": _codigo(segredo, 1)}).status_code == 429


def test_desafio_forjado_ou_sessao_como_desafio(client):
    h = entrar(client)
    segredo, _, h2 = _ligar(client, h)
    sessao = h2["Authorization"].split()[1]
    for d in (sessao, criar_token(1, 1), "abc.def.ghi"):
        assert client.post("/auth/2fa/entrar", json={"desafio": d, "codigo": _codigo(segredo, 1)}).status_code == 401


def test_desafio_expira_ao_sair(client):
    """Sair (ou trocar a senha) sobe a versão de sessão: o desafio emitido antes deixa de valer."""
    h = entrar(client)
    segredo, _, h2 = _ligar(client, h)
    desafio = _login(client).json()["desafio"]
    client.post("/auth/logout", headers=h2)
    assert client.post("/auth/2fa/entrar", json={"desafio": desafio, "codigo": _codigo(segredo, 1)}).status_code == 401


def test_configurar_exige_senha_e_ativar_exige_codigo(client):
    h = entrar(client)
    assert client.post("/auth/2fa/configurar", json={"senha": "errada"}, headers=h).status_code == 400
    client.post("/auth/2fa/configurar", json={"senha": SENHA}, headers=h)
    assert client.post("/auth/2fa/ativar", json={"codigo": "123456"}, headers=h).status_code == 400
    # Ainda desligada: login normal
    assert "token" in _login(client).json()


def test_desativar(client):
    h = entrar(client)
    segredo, _, h2 = _ligar(client, h)
    assert client.post("/auth/2fa/desativar", json={"senha": "errada", "codigo": _codigo(segredo, 1)}, headers=h2).status_code == 400
    assert client.post("/auth/2fa/desativar", json={"senha": SENHA, "codigo": "000000"}, headers=h2).status_code == 400
    assert client.post("/auth/2fa/desativar", json={"senha": SENHA, "codigo": _codigo(segredo, 1)}, headers=h2).status_code == 204
    assert "token" in _login(client).json()


def test_novos_codigos(client):
    h = entrar(client)
    segredo, antigos, h2 = _ligar(client, h)
    r = client.post("/auth/2fa/novos-codigos", json={"codigo": _codigo(segredo, 1)}, headers=h2)
    assert r.status_code == 200
    desafio = _login(client).json()["desafio"]
    assert client.post("/auth/2fa/entrar", json={"desafio": desafio, "codigo": antigos[1]}).status_code == 400
    assert client.post("/auth/2fa/entrar", json={"desafio": desafio, "codigo": r.json()["codigos"][0]}).status_code == 200


def test_cli_desligar(client):
    from app.cli import desligar_2fa

    h = entrar(client)
    _ligar(client, h)
    desligar_2fa(EMAIL)
    assert "token" in _login(client).json()


def test_segredo_nao_volta_depois_de_ligado(client):
    h = entrar(client)
    _, _, h2 = _ligar(client, h)
    assert "segredo" not in client.get("/auth/2fa", headers=h2).text
    assert client.post("/auth/2fa/configurar", json={"senha": SENHA}, headers=h2).status_code == 409


def test_hash_dos_codigos_no_banco(client):
    from app.db import SessionLocal

    h = entrar(client)
    _, codigos, _ = _ligar(client, h)
    with SessionLocal() as db:
        reg = db.get(f2.DoisFatores, 1)
        assert codigos[0].replace("-", "") not in reg.recuperacao
