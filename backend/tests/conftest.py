import os
import sys
import tempfile

import pytest

# Banco temporário e chave de teste ANTES de importar o app.
_tmp = tempfile.mkdtemp()
# TESTE_DATABASE_URL roda a suíte num Postgres de verdade (ex.: com pgvector), que pega o que o SQLite esconde.
os.environ["DATABASE_URL"] = os.environ.get("TESTE_DATABASE_URL") or f"sqlite:///{_tmp}/teste.db"
os.environ["PASTA_ANEXOS"] = f"{_tmp}/anexos"
os.environ["SECRET_KEY"] = "chave-de-teste-com-mais-de-32-caracteres!!"
# Teto geral por IP desligado na suíte (todas as chamadas vêm do mesmo "IP"); test_seguranca_appsec.py testa ligado.
os.environ["LIMITE_POR_MINUTO"] = "0"
sys.path.insert(0, os.path.dirname(os.path.dirname(__file__)))

from fastapi.testclient import TestClient  # noqa: E402

from app.cli import criar_dentista  # noqa: E402
from app.db import Base, engine  # noqa: E402
from app.main import app  # noqa: E402
from app.security import limite_login  # noqa: E402

SENHA = "SenhaForte123"


@pytest.fixture(autouse=True)
def banco_limpo():
    Base.metadata.drop_all(engine)
    Base.metadata.create_all(engine)
    limite_login.reset()
    from app.routers.cadastro import limite_cadastro, limite_consulta

    limite_cadastro.zera_tudo()
    from app.dois_fatores import limite_2fa

    limite_2fa.zera_tudo()
    limite_consulta.zera_tudo()
    yield


@pytest.fixture
def client():
    return TestClient(app)


def entrar(client, email="ana@consultorio.com", clinica="Consultório Sorriso"):
    criar_dentista(clinica, "Dra. Ana", email, SENHA, "CRO-PA 1234")
    r = client.post("/auth/login", json={"email": email, "senha": SENHA})
    assert r.status_code == 200, r.text
    return {"Authorization": f"Bearer {r.json()['token']}"}


@pytest.fixture
def auth(client):
    return entrar(client)
