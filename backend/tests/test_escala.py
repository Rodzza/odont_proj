"""Etapa 1 da escala: o backend precisa funcionar igual com 2+ servidores atrás do balanceador."""
import os
import threading

import pytest
from sqlalchemy import create_engine, select, text

from conftest import entrar
from app.db import SessionLocal, criar_tabelas
from app.models import Auditoria, TentativaLogin
from app.security import LimiteTentativas, limite_login


def test_limite_de_login_vale_entre_servidores():
    """Antes ficava na memória de cada servidor: com 2, o atacante tinha o dobro de tentativas.
    Agora dois freios (= dois servidores) leem o mesmo banco."""
    servidor1, servidor2 = LimiteTentativas(), LimiteTentativas()
    for _ in range(3):
        servidor1.falhou("ana@consultorio.com", "203.0.113.7")
    for _ in range(2):
        servidor2.falhou("ana@consultorio.com", "203.0.113.7")
    assert servidor1.bloqueado("ana@consultorio.com", "203.0.113.7")
    assert servidor2.bloqueado("ana@consultorio.com", "203.0.113.7")


def test_tentativas_nao_guardam_email_nem_ip_em_claro():
    limite_login.falhou("ana@consultorio.com", "203.0.113.7")
    with SessionLocal() as db:
        chaves = db.scalars(select(TentativaLogin.chave)).all()
    assert len(chaves) == 3
    assert all("ana" not in c and "203.0" not in c and len(c) == 64 for c in chaves)


def test_tentativas_antigas_somem_e_nao_contam():
    curto = LimiteTentativas(por_email_ip=1, janela=60)
    with SessionLocal() as db:  # falha de 2 minutos atrás, fora da janela
        db.add(TentativaLogin(chave=curto._chaves("a@b.com", "1.1.1.1")["ei"], momento=0))
        db.commit()
    assert not curto.bloqueado("a@b.com", "1.1.1.1")
    curto.falhou("x@b.com", "2.2.2.2")  # a faxina roda a cada falha
    with SessionLocal() as db:
        assert db.scalar(select(TentativaLogin).where(TentativaLogin.momento == 0)) is None


def test_sucesso_zera_so_o_alvo_direcionado():
    for _ in range(4):
        limite_login.falhou("ana@consultorio.com", "203.0.113.7")
    limite_login.sucesso("ana@consultorio.com", "203.0.113.7")
    with SessionLocal() as db:
        assert db.scalar(select(TentativaLogin).where(
            TentativaLogin.chave == limite_login._chaves("ana@consultorio.com", "203.0.113.7")["ei"])) is None
        assert len(db.scalars(select(TentativaLogin)).all()) == 8  # e-mail e IP seguem contando


def test_auditoria_grava_ip_real_atras_do_balanceador(monkeypatch):
    monkeypatch.setenv("CONFIAR_PROXY", "true")
    from app.config import settings
    settings.cache_clear()
    try:
        from fastapi.testclient import TestClient
        from app.main import app
        c = TestClient(app)
        h = entrar(c)
        c.get("/pacientes", headers={**h, "X-Forwarded-For": "1.2.3.4, 198.51.100.9"})
        c.post("/pacientes", json={"nome": "Paciente Teste"}, headers={**h, "X-Forwarded-For": "1.2.3.4, 198.51.100.9"})
        with SessionLocal() as db:
            ips = set(db.scalars(select(Auditoria.ip)).all())
        assert "198.51.100.9" in ips and "1.2.3.4" not in ips
    finally:
        settings.cache_clear()


def test_criar_tabelas_e_idempotente():
    criar_tabelas()
    criar_tabelas()


PG = os.environ.get("TESTE_POSTGRES_URL")  # ex.: postgresql+psycopg://postgres@localhost:5432/teste


@pytest.mark.skipif(not PG, reason="defina TESTE_POSTGRES_URL para testar no Postgres")
def test_postgres_varios_servidores_subindo_juntos_e_rls(monkeypatch):
    """4 servidores sobem ao mesmo tempo num banco vazio: nenhum cai e toda tabela fica com RLS."""
    import app.db as dbmod

    eng = create_engine(PG)
    with eng.begin() as conn:
        conn.execute(text("DROP SCHEMA public CASCADE; CREATE SCHEMA public"))
    monkeypatch.setattr(dbmod, "engine", create_engine(PG, pool_size=8))
    erros = []

    def sobe():
        try:
            dbmod.criar_tabelas()
        except Exception as e:  # pragma: no cover
            erros.append(e)

    ts = [threading.Thread(target=sobe) for _ in range(4)]
    for t in ts:
        t.start()
    for t in ts:
        t.join()
    assert not erros
    with eng.connect() as conn:
        sem_rls = conn.scalars(text(
            "SELECT relname FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace "
            "WHERE n.nspname = 'public' AND c.relkind = 'r' AND NOT c.relrowsecurity")).all()
    assert sem_rls == []
