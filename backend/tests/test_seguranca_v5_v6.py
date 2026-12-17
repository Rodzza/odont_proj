"""Regressão da V5 (PyJWT rejeita header crit desconhecido) e V6 (headers de segurança)."""
import jwt
from datetime import datetime, timedelta, timezone

from conftest import entrar
from app.config import settings
from app.security import ler_token


def test_pyjwt_rejeita_crit_desconhecido():
    """V5 (PYSEC-2026-120): token com 'crit' listando extensão desconhecida é recusado."""
    tok = jwt.encode(
        {"sub": "1", "cli": 1, "exp": datetime.now(timezone.utc) + timedelta(hours=1)},
        settings().secret_key, algorithm="HS256", headers={"crit": ["exp-ext"]},
    )
    assert ler_token(tok) is None


def test_headers_de_seguranca_na_api(client):
    r = client.get("/health")
    assert r.headers["Strict-Transport-Security"].startswith("max-age=")
    assert r.headers["Content-Security-Policy"] == "default-src 'none'; frame-ancestors 'none'; base-uri 'none'"
    assert "camera=()" in r.headers["Permissions-Policy"]
    assert r.headers["X-Frame-Options"] == "DENY"


def test_headers_de_seguranca_tambem_em_resposta_autenticada(client):
    auth = entrar(client)
    r = client.get("/auth/eu", headers=auth)
    assert "Content-Security-Policy" in r.headers
    assert "Strict-Transport-Security" in r.headers
