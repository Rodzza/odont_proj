"""Ciclo 2: propriedades de rejeição do JWT (trava o comportamento após o upgrade do PyJWT 2.15)."""
import base64
import json
from datetime import datetime, timedelta, timezone

import jwt

from app.security import criar_token
from conftest import entrar, SENHA


def _tok(client):
    entrar(client)
    return client.post("/auth/login", json={"email": "ana@consultorio.com", "senha": SENHA}).json()["token"]


def _eu(client, t):
    return client.get("/auth/eu", headers={"Authorization": f"Bearer {t}"}).status_code


def _b64(o):
    return base64.urlsafe_b64encode(json.dumps(o).encode()).rstrip(b"=").decode()


def test_token_valido_entra(client):
    assert _eu(client, _tok(client)) == 200


def test_alg_none_e_sem_assinatura_recusados(client):
    from app.config import settings
    dec = jwt.decode(_tok(client), settings().secret_key, algorithms=["HS256"])
    assert _eu(client, f"{_b64({'alg': 'none', 'typ': 'JWT'})}.{_b64(dec)}.") == 401
    assert _eu(client, f"{_b64({'alg': 'HS256'})}.{_b64(dec)}.") == 401


def test_chave_errada_recusada(client):
    from app.config import settings
    dec = jwt.decode(_tok(client), settings().secret_key, algorithms=["HS256"])
    assert _eu(client, jwt.encode(dec, "outra-chave-qualquer-com-32-caracteres!!", algorithm="HS256")) == 401


def test_expirado_e_sem_exp_recusados(client):
    from app.config import settings
    dec = jwt.decode(_tok(client), settings().secret_key, algorithms=["HS256"])
    k = settings().secret_key
    assert _eu(client, jwt.encode({**dec, "exp": datetime.now(timezone.utc) - timedelta(seconds=1)}, k, algorithm="HS256")) == 401
    assert _eu(client, jwt.encode({"sub": dec["sub"], "cli": dec["cli"], "sv": 0}, k, algorithm="HS256")) == 401


def test_sub_inexistente_recusado(client):
    entrar(client)
    assert _eu(client, criar_token(99999, 1, 0)) == 401
