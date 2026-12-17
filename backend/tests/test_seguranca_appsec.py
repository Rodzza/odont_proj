"""Auditoria AppSec de 17/12: teto geral por IP e trava de acesso direto (Cloudflare)."""
from fastapi import FastAPI
from fastapi.testclient import TestClient

from app.protecao import LimitePorIP, OrigemCloudflare


def _app(**kw):
    a = FastAPI()

    @a.get("/x")
    def x():
        return {"ok": True}

    @a.get("/health")
    def h():
        return {"ok": True}

    @a.post("/stripe/webhook")
    def w():
        return {"ok": True}

    if "por_minuto" in kw:
        a.add_middleware(LimitePorIP, por_minuto=kw["por_minuto"], confiar_proxy=kw.get("proxy", False))
    if "segredo" in kw:
        a.add_middleware(OrigemCloudflare, segredo=kw["segredo"])
    return TestClient(a)


def test_teto_por_ip():
    c = _app(por_minuto=3)
    assert [c.get("/x").status_code for _ in range(4)] == [200, 200, 200, 429]
    assert c.get("/x").headers.get("retry-after") == "60"
    assert c.get("/health").status_code == 200  # o Render precisa ver o servidor vivo


def test_teto_por_ip_nao_se_dribla_com_x_forwarded_for():
    c = _app(por_minuto=2, proxy=True)
    # Atrás do proxy vale o ÚLTIMO IP (o que o proxy põe); trocar os da esquerda não ajuda
    codigos = [c.get("/x", headers={"X-Forwarded-For": f"10.0.0.{i}, 200.1.1.1"}).status_code for i in range(3)]
    assert codigos == [200, 200, 429]
    assert c.get("/x", headers={"X-Forwarded-For": "200.9.9.9"}).status_code == 200  # outro cliente real


def test_teto_zero_desliga():
    c = _app(por_minuto=0)
    assert all(c.get("/x").status_code == 200 for _ in range(10))


def test_origem_cloudflare():
    c = _app(segredo="s3gredo-longo")
    assert c.get("/x").status_code == 403
    assert c.get("/x", headers={"X-DentFlow-Origem": "errado"}).status_code == 403
    assert c.get("/x", headers={"X-DentFlow-Origem": "s3gredo-longo"}).status_code == 200
    assert c.get("/health").status_code == 200
    assert c.post("/stripe/webhook").status_code == 200  # a Stripe chama direto (assinado)


def test_origem_sem_segredo_nao_bloqueia():
    assert _app(segredo="").get("/x").status_code == 200


def test_app_real_tem_as_protecoes():
    from app.main import app

    nomes = {m.cls.__name__ for m in app.user_middleware}
    assert {"LimitePorIP", "OrigemCloudflare", "CORSMiddleware", "LimiteCorpo"} <= nomes
    # CORS por fora: o 429/403 chega na tela com cabeçalho de CORS
    ordem = [m.cls.__name__ for m in app.user_middleware]
    assert ordem.index("CORSMiddleware") < ordem.index("LimitePorIP")


def test_docs_fechados_em_producao(monkeypatch):
    from app import config, main

    monkeypatch.setenv("AMBIENTE", "prod")
    config.settings.cache_clear()
    try:
        c = TestClient(main.criar_app())
        for p in ("/docs", "/redoc", "/openapi.json"):
            assert c.get(p).status_code == 404, p
    finally:
        config.settings.cache_clear()


def test_ip_real_atras_do_cloudflare(monkeypatch):
    from starlette.requests import Request

    from app import config
    from app.security import ip_cliente

    def req(h):
        return Request({"type": "http", "headers": [(k.encode(), v.encode()) for k, v in h.items()], "client": ("1.1.1.1", 1)})

    h = {"cf-connecting-ip": "200.1.2.3", "x-forwarded-for": "9.9.9.9, 172.70.0.1"}
    assert ip_cliente(req(h), True) == "172.70.0.1"  # sem Cloudflare configurado, ignora o CF-Connecting-IP
    monkeypatch.setenv("SEGREDO_ORIGEM", "x" * 32)
    config.settings.cache_clear()
    try:
        assert ip_cliente(req(h), True) == "200.1.2.3"
    finally:
        config.settings.cache_clear()
