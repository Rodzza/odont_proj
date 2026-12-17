"""Planos, Stripe (sempre simulada aqui) e o que cada plano libera."""
import hashlib
import hmac
import json
import time

import pytest
import stripe
from fastapi import Depends, FastAPI
from fastapi.testclient import TestClient

from app.cli import definir_plano
from app.config import settings
from app.planos import exige_recurso

from conftest import entrar

SEGREDO = "whsec_teste"
PRECOS = {"essencial": "price_ess", "profissional": "price_pro", "clinica": "price_cli"}


@pytest.fixture
def stripe_ligada(monkeypatch):
    cfg = settings()
    monkeypatch.setattr(cfg, "stripe_secret_key", "sk_test_falsa")
    monkeypatch.setattr(cfg, "stripe_webhook_secret", SEGREDO)
    for k, v in PRECOS.items():
        monkeypatch.setattr(cfg, f"stripe_price_{k}", v)
    chamadas = {}

    class Obj(dict):
        def to_dict(self):
            return dict(self)

    def criar_checkout(**kw):
        chamadas["checkout"] = kw
        return Obj(url="https://checkout.stripe.com/c/pay/teste")

    def criar_portal(**kw):
        chamadas["portal"] = kw
        return Obj(url="https://billing.stripe.com/p/teste")

    def pegar_sub(sid, **kw):
        return Obj(_sub(sid, "price_ess", "active"))

    def mudar_sub(sid, **kw):
        chamadas["modify"] = kw
        sub = _sub(sid, kw["items"][0]["price"] if "items" in kw else "price_ess", "active")
        if "cancel_at_period_end" in kw:
            sub["cancel_at_period_end"] = kw["cancel_at_period_end"]
        return Obj(sub)

    monkeypatch.setattr(stripe.checkout.Session, "create", criar_checkout)
    monkeypatch.setattr(stripe.billing_portal.Session, "create", criar_portal)
    monkeypatch.setattr(stripe.Subscription, "retrieve", pegar_sub)
    monkeypatch.setattr(stripe.Subscription, "modify", mudar_sub)
    return chamadas


def _sub(sid, preco, status, clinica_id=1, customer="cus_1"):
    return {
        "id": sid, "object": "subscription", "status": status, "customer": customer,
        "metadata": {"clinica_id": str(clinica_id)},
        "items": {"data": [{"id": "si_1", "price": {"id": preco}, "current_period_end": 1798761600}]},
    }


def _evento(client, tipo, obj, criado=None, segredo=SEGREDO):
    corpo = json.dumps({"id": "evt_1", "type": tipo, "created": criado or int(time.time()), "data": {"object": obj}})
    t = int(time.time())
    sig = hmac.new(segredo.encode(), f"{t}.{corpo}".encode(), hashlib.sha256).hexdigest()
    return client.post("/stripe/webhook", content=corpo, headers={"stripe-signature": f"t={t},v1={sig}", "content-type": "application/json"})


def _assinar(client, clinica_id=1, plano="essencial", sid="sub_1", customer="cus_1"):
    obj = {"id": "cs_1", "mode": "subscription", "client_reference_id": str(clinica_id), "customer": customer,
           "subscription": sid, "payment_status": "paid", "metadata": {"clinica_id": str(clinica_id), "plano": plano}}
    assert _evento(client, "checkout.session.completed", obj).status_code == 200


def test_conta_existente_e_fundador_com_tudo(client, auth):
    r = client.get("/plano", headers=auth).json()
    assert r["plano"] == "fundador" and r["situacao"] == "ativa"
    assert {"painel_financeiro", "ortodontia", "ia"} <= set(r["recursos"])
    assert [p["codigo"] for p in r["planos"]] == ["essencial", "profissional", "clinica"]
    assert [p["preco"] for p in r["planos"]] == [12900, 21900, 34900]
    assert r["pagamento_configurado"] is False and not any(p["disponivel"] for p in r["planos"])


def test_sem_stripe_configurada_nao_cobra(client, auth):
    r = client.post("/plano/checkout", json={"plano": "essencial", "aceite_condicoes": True}, headers=auth)
    assert r.status_code == 503
    assert client.post("/stripe/webhook", content=b"{}").status_code == 503


def test_checkout_abre_pagamento_da_clinica_certa(client, auth, stripe_ligada):
    r = client.post("/plano/checkout", json={"plano": "profissional", "aceite_condicoes": True}, headers={**auth, "Origin": "http://localhost:5173"})
    assert r.status_code == 200 and r.json()["url"].startswith("https://checkout.stripe.com")
    kw = stripe_ligada["checkout"]
    assert kw["mode"] == "subscription" and kw["line_items"] == [{"price": "price_pro", "quantity": 1}]
    assert kw["client_reference_id"] == "1" and kw["subscription_data"]["metadata"]["plano"] == "profissional"
    assert kw["customer_email"] == "ana@consultorio.com" and kw["api_key"] == "sk_test_falsa"
    assert kw["success_url"] == "http://localhost:5173/?plano=ok"
    # Origem estranha não vira link de volta
    client.post("/plano/checkout", json={"plano": "essencial", "aceite_condicoes": True}, headers={**auth, "Origin": "https://golpe.example"})
    assert stripe_ligada["checkout"]["success_url"].startswith("http://localhost:5173/")
    # Ainda não pagou: continua Fundador
    assert client.get("/plano", headers=auth).json()["plano"] == "fundador"
    assert client.post("/plano/checkout", json={"plano": "fundador"}, headers=auth).status_code == 422


def test_webhook_recusa_assinatura_falsa(client, auth, stripe_ligada):
    r = _evento(client, "customer.subscription.deleted", _sub("sub_1", "price_ess", "canceled"), segredo="whsec_errado")
    assert r.status_code == 400
    assert client.post("/stripe/webhook", content=b"{}", headers={"stripe-signature": "t=1,v1=abc"}).status_code == 400
    assert client.get("/plano", headers=auth).json()["plano"] == "fundador"


def test_pagamento_ativa_plano_e_limita_recursos(client, auth, stripe_ligada):
    _assinar(client)
    r = client.get("/plano", headers=auth).json()
    assert r["plano"] == "essencial" and r["situacao"] == "ativa" and r["pode_gerenciar"]
    assert "painel_financeiro" not in r["recursos"] and "orcamentos" in r["recursos"]

    _evento(client, "customer.subscription.updated", _sub("sub_1", "price_cli", "active"))
    r = client.get("/plano", headers=auth).json()
    assert r["plano"] == "clinica" and "ortodontia" in r["recursos"] and r["fim_periodo"].startswith("2027")

    # Evento velho chegando depois não desfaz
    _evento(client, "customer.subscription.updated", _sub("sub_1", "price_ess", "active"), criado=1000)
    assert client.get("/plano", headers=auth).json()["plano"] == "clinica"

    assert client.post("/plano/portal", headers=auth).json()["url"].startswith("https://billing.stripe.com")
    assert stripe_ligada["portal"]["customer"] == "cus_1"


def test_troca_de_plano_usa_a_mesma_assinatura(client, auth, stripe_ligada):
    _assinar(client)
    r = client.post("/plano/checkout", json={"plano": "profissional", "aceite_condicoes": True}, headers=auth)
    assert r.status_code == 200 and r.json()["url"] is None
    assert stripe_ligada["modify"]["items"] == [{"id": "si_1", "price": "price_pro"}]
    assert "checkout" not in stripe_ligada
    assert client.get("/plano", headers=auth).json()["plano"] == "profissional"


def test_atraso_continua_usando_cancelamento_suspende(client, auth, stripe_ligada):
    _assinar(client)
    _evento(client, "customer.subscription.updated", _sub("sub_1", "price_ess", "past_due"))
    assert client.get("/plano", headers=auth).json()["situacao"] == "atrasada"
    assert client.post("/pacientes", json={"nome": "Paciente Novo"}, headers=auth).status_code == 201

    _evento(client, "customer.subscription.deleted", _sub("sub_1", "price_ess", "canceled"))
    assert client.get("/plano", headers=auth).json()["situacao"] == "suspensa"
    # Vê tudo, não grava; e consegue assinar de novo
    assert client.get("/pacientes", headers=auth).status_code == 200
    r = client.post("/pacientes", json={"nome": "Outro"}, headers=auth)
    assert r.status_code == 402 and "Plano" in r.json()["detail"]
    assert client.post("/plano/checkout", json={"plano": "essencial", "aceite_condicoes": True}, headers=auth).json()["url"]
    assert stripe_ligada["checkout"]["customer"] == "cus_1"

    _evento(client, "customer.subscription.created", _sub("sub_2", "price_ess", "active"))
    assert client.get("/plano", headers=auth).json()["situacao"] == "ativa"
    assert client.post("/pacientes", json={"nome": "Outro"}, headers=auth).status_code == 201


def test_webhook_de_um_consultorio_nao_mexe_no_outro(client, auth, stripe_ligada):
    b = entrar(client, "bia@outro.com", "Clínica B")
    _assinar(client, clinica_id=1)
    _evento(client, "customer.subscription.deleted", _sub("sub_1", "price_ess", "canceled"))
    assert client.get("/plano", headers=b).json()["plano"] == "fundador"
    assert client.post("/pacientes", json={"nome": "Paciente B"}, headers=b).status_code == 201
    # B não abre o portal de A
    assert client.post("/plano/portal", headers=b).status_code == 404


def test_rota_protegida_por_plano(client, auth, stripe_ligada):
    from app.db import get_db

    mini = FastAPI()
    mini.dependency_overrides = {}

    @mini.get("/painel")
    def painel(u=Depends(exige_recurso("painel_financeiro")), db=Depends(get_db)):
        return {"ok": True}

    c = TestClient(mini)
    assert c.get("/painel", headers=auth).status_code == 200  # Fundador
    _assinar(client)
    r = c.get("/painel", headers=auth)
    assert r.status_code == 403 and "Profissional" in r.json()["detail"]
    _evento(client, "customer.subscription.updated", _sub("sub_1", "price_pro", "active"))
    assert c.get("/painel", headers=auth).status_code == 200


def test_cli_define_plano(client, auth):
    assert definir_plano("ana@consultorio.com", "clinica") == "Clínica"
    assert client.get("/plano", headers=auth).json()["plano"] == "clinica"
    with pytest.raises(ValueError):
        definir_plano("ana@consultorio.com", "ouro")
