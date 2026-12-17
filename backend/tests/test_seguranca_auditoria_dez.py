"""Regressões da auditoria completa de 07/12/2026 (12 controles do guia seguranca-dev).

A1 corpo em pedaços (chunked) furava o limite de tamanho, sem login.
A2 erro de SQL gravava no log os valores da consulta (dados do paciente).
A3 id ou valor maior que a coluna do Postgres virava 500 em vez de 422.
A4 erro de validação devolvia o valor enviado (a senha voltava inteira).
A5 erro inesperado: 500 genérico com código, sem detalhe interno.
A6 /openapi.json ficava público em produção.
"""
import logging

from sqlalchemy.exc import DataError

from conftest import entrar


def _pedacos(total: int, pedaco: int = 1024 * 1024):
    """Gerador = httpx manda Transfer-Encoding: chunked, sem Content-Length."""
    enviado = 0
    while enviado < total:
        n = min(pedaco, total - enviado)
        enviado += n
        yield b"A" * n


# ---------- A1: chunked ----------


def test_a1_chunked_gigante_sem_login_cortado(client):
    r = client.post("/auth/login", content=_pedacos(30 * 1024 * 1024), headers={"Content-Type": "application/json"})
    assert r.status_code == 413


def test_a1_chunked_gigante_no_upload_cortado(client):
    r = client.post(
        "/pacientes/1/anexos",
        content=_pedacos(30 * 1024 * 1024),
        headers={"Content-Type": "multipart/form-data; boundary=x"},
    )
    assert r.status_code == 413


def test_a1_chunked_pequeno_continua_funcionando(client):
    """Um corpo legítimo em pedaços (alguns clientes mandam assim) segue normal."""
    auth = entrar(client)
    corpo = b'{"nome": "Fulano em Pedacos"}'
    r = client.post("/pacientes", content=(corpo[i:i + 5] for i in range(0, len(corpo), 5)),
                    headers={**auth, "Content-Type": "application/json"})
    assert r.status_code == 201, r.text


# ---------- A2: valores de SQL fora do log ----------


def test_a2_engine_esconde_parametros():
    from app.db import engine

    assert engine.hide_parameters is True


# ---------- A3: valor fora do limite do banco ----------


def test_a3_dataerror_vira_422(client, monkeypatch):
    """No Postgres, /pacientes/99999999999 estoura o int4 (NumericValueOutOfRange); no SQLite dos
    testes não estoura, então simulamos o mesmo DataError."""
    from app.routers import pacientes

    auth = entrar(client)

    def estoura(*a, **k):
        raise DataError("SELECT ... WHERE paciente.id = %(pk)s", {"pk": 99999999999}, Exception("integer out of range"))

    monkeypatch.setattr(pacientes, "_do_consultorio", estoura)
    r = client.get("/pacientes/99999999999", headers=auth)
    assert r.status_code == 422
    assert r.json() == {"detail": "Algum valor está fora do limite permitido."}
    assert "SELECT" not in r.text


# ---------- A4: validação não ecoa o valor ----------


def test_a4_validacao_nao_devolve_senha(client):
    senha = "SegredoMuitoLongo" * 20  # > 200 caracteres
    r = client.post("/auth/login", json={"email": "ana@consultorio.com", "senha": senha})
    assert r.status_code == 422
    assert "SegredoMuitoLongo" not in r.text
    erro = r.json()["detail"][0]
    assert erro["loc"] == ["body", "senha"] and erro["msg"]  # o app ainda mostra o motivo


def test_a4_mensagem_de_validacao_continua_util(client, auth):
    r = client.post("/pacientes", headers=auth, json={"nome": "Fulano", "cpf": "11111111111"})
    assert r.status_code == 422
    assert "CPF inválido" in r.json()["detail"][0]["msg"]
    assert "11111111111" not in r.text


# ---------- A5: erro inesperado ----------


def test_a5_erro_inesperado_generico_com_codigo(monkeypatch, caplog):
    from fastapi.testclient import TestClient

    from app.main import app
    from app.routers import pacientes

    client = TestClient(app, raise_server_exceptions=False)
    auth = entrar(client)

    def quebra(*a, **k):
        raise RuntimeError("/srv/app/segredo.py linha 42 CPF 52998224725")

    monkeypatch.setattr(pacientes, "_do_consultorio", quebra)
    with caplog.at_level(logging.ERROR, logger="dentflow"):
        r = client.get("/pacientes/1", headers={**auth, "Origin": "http://localhost:5173"})
    assert r.status_code == 500
    corpo = r.json()
    assert corpo["requestId"] and corpo["requestId"] in corpo["detail"]
    for vazamento in ("segredo.py", "52998224725", "Traceback", "RuntimeError"):
        assert vazamento not in r.text
    # O app (outra origem) consegue ler a mensagem em vez de "Sem conexão".
    assert r.headers.get("access-control-allow-origin") == "http://localhost:5173"
    assert r.headers.get("x-content-type-options") == "nosniff"
    assert any(corpo["requestId"] in m for m in caplog.messages)


# ---------- A6: esquema da API fechado em produção ----------


def test_a6_openapi_fechado_em_prod(monkeypatch):
    from fastapi.testclient import TestClient

    from app import config, main

    monkeypatch.setenv("AMBIENTE", "prod")
    config.settings.cache_clear()
    try:
        c = TestClient(main.criar_app())
        assert c.get("/openapi.json").status_code == 404
        assert c.get("/docs").status_code == 404
        assert c.get("/health").status_code == 200
    finally:
        config.settings.cache_clear()


def test_a6_openapi_aberto_em_dev(client):
    assert client.get("/openapi.json").status_code == 200


# ---------- Controle 08: senhas (confirmação, sem mudança de código) ----------


def test_08_argon2id_com_sal_e_parametros_minimos():
    from argon2 import extract_parameters

    from app.security import confere_senha, hash_senha

    h1, h2 = hash_senha("SenhaFicticia123"), hash_senha("SenhaFicticia123")
    assert h1.startswith("$argon2id$") and h1 != h2  # mesma senha, hashes diferentes (sal)
    p = extract_parameters(h1)
    assert p.memory_cost >= 19 * 1024 and p.time_cost >= 2 and p.parallelism >= 1  # mínimo OWASP
    assert confere_senha("SenhaFicticia123", h1) and not confere_senha("SenhaFicticia124", h1)
