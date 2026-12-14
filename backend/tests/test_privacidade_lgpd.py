"""Privacidade e cobrança justa (auditoria LGPD de 14/12/2026).

- Perfil secretária: o SERVIDOR bloqueia prontuário clínico e assinatura (não é só esconder botão).
- Aceite dos Termos/Política (cadastro) e das condições da assinatura fica registrado com versão e IP.
- Assinar exige confirmar valor, renovação automática e como cancelar.
- Cancelar é um clique, sem retenção; desfazer também; pedido de reembolso vira protocolo.
- RLS: comandos cobrem todas as tabelas do app.
"""
from sqlalchemy import select

from app.cancelamento import CancelamentoAgendado, PedidoReembolso
from app.cli import definir_plano, definir_papel, reembolsos, responder_reembolso
from app.db import Base, SessionLocal, engine
from app.lgpd import AceiteTermos, comandos_rls, proteger_tabelas

from conftest import SENHA, entrar
from test_cadastro import corpo
from test_planos import _assinar, _evento, _sub, stripe_ligada  # noqa: F401  (fixture)

PNG = b"\x89PNG\r\n\x1a\n" + b"\x00" * 64


def _secretaria(client, a):
    """Cria uma secretária no mesmo consultório da Dra. Ana e devolve o token dela."""
    from app.cli import criar_dentista

    criar_dentista("Consultório Sorriso", "Carla Secretária", "carla@consultorio.com", SENHA)
    definir_papel("carla@consultorio.com", "secretaria")
    r = client.post("/auth/login", json={"email": "carla@consultorio.com", "senha": SENHA})
    assert r.status_code == 200 and r.json()["papel"] == "secretaria"
    return {"Authorization": f"Bearer {r.json()['token']}"}


def test_secretaria_nao_ve_prontuario_clinico_no_servidor(client, auth):
    pid = client.post("/pacientes", json={"nome": "Paciente X", "telefone": "91988887777"}, headers=auth).json()["id"]
    client.post(f"/pacientes/{pid}/evolucoes", json={"texto": "Texto clínico sigiloso"}, headers=auth)
    anexo = client.post(f"/pacientes/{pid}/anexos", files={"arquivo": ("r.png", PNG, "image/png")}, headers=auth).json()["id"]
    sec = _secretaria(client, auth)

    bloqueadas = [
        ("GET", f"/pacientes/{pid}/anamnese"), ("PUT", f"/pacientes/{pid}/anamnese"),
        ("GET", f"/pacientes/{pid}/evolucoes"), ("POST", f"/pacientes/{pid}/evolucoes"),
        ("GET", f"/pacientes/{pid}/odontograma"), ("PUT", f"/pacientes/{pid}/odontograma/16"),
        ("GET", f"/pacientes/{pid}/anexos"), ("GET", f"/anexos/{anexo}/arquivo"), ("POST", f"/anexos/{anexo}/arquivar"),
        ("GET", f"/pacientes/{pid}/periodontogramas"), ("POST", f"/pacientes/{pid}/periodontogramas"),
        ("GET", f"/pacientes/{pid}/termos"), ("GET", "/termos/modelo"),  # TCLE (PR 21)
        ("POST", "/tratamentos/1/finalizar"), ("POST", "/tratamentos/1/reabrir"),  # escreve na evolução
        ("POST", "/plano/checkout"), ("POST", "/plano/portal"), ("POST", "/plano/cancelar"),
        ("POST", "/plano/reembolso"), ("GET", "/plano/reembolsos"),
    ]
    for m, url in bloqueadas:
        r = client.request(m, url, headers=sec, json={"texto": "x", "plano": "essencial", "motivo": "quero dinheiro"})
        assert r.status_code == 403, (m, url, r.status_code, r.text)
        assert "sigiloso" not in r.text

    # O que a secretária precisa para trabalhar continua liberado
    assert client.get("/pacientes", headers=sec).status_code == 200
    assert client.get(f"/pacientes/{pid}", headers=sec).status_code == 200
    assert client.post("/consultas", json={"paciente_id": pid, "inicio": "2026-12-20T09:00", "duracao_min": 30}, headers=sec).status_code == 201
    assert client.get("/procedimentos", headers=sec).status_code == 200
    assert client.get("/plano", headers=sec).status_code == 200
    assert client.get("/auth/eu", headers=sec).json()["papel"] == "secretaria"
    # Dentista continua com tudo
    assert client.get(f"/pacientes/{pid}/evolucoes", headers=auth).status_code == 200
    assert client.get("/auth/eu", headers=auth).json()["papel"] == "dentista"


def test_cadastro_registra_aceite_com_versao_e_ip(client):
    r = client.post("/cadastro", json=corpo(tipo_pessoa="fisica", documento="529.982.247-25"))
    assert r.status_code == 201, r.text
    with SessionLocal() as db:
        docs = {(a.documento, a.versao) for a in db.scalars(select(AceiteTermos))}
    assert {d for d, _ in docs} == {"termos", "privacidade"}
    assert all(v for _, v in docs)
    # Sem aceite: recusado no servidor (não só na tela)
    r = client.post("/cadastro", json=corpo(tipo_pessoa="fisica", documento="529.982.247-25", email="outra@x.com", aceite=False))
    assert r.status_code == 422


def test_assinar_exige_confirmar_condicoes_e_registra(client, auth, stripe_ligada):  # noqa: F811
    r = client.post("/plano/checkout", json={"plano": "essencial"}, headers=auth)
    assert r.status_code == 422 and "renovação" in r.json()["detail"]
    assert "checkout" not in stripe_ligada
    r = client.post("/plano/checkout", json={"plano": "essencial", "aceite_condicoes": True}, headers=auth)
    assert r.status_code == 200
    # Só cartão, como a tela e o FAQ dizem (Pix e boleto: "ainda não aceitamos")
    assert stripe_ligada["checkout"]["payment_method_types"] == ["card"]
    with SessionLocal() as db:
        assert db.scalar(select(AceiteTermos).where(AceiteTermos.documento == "assinatura"))


def test_cancelar_e_um_clique_e_desfazer_tambem(client, auth, stripe_ligada):  # noqa: F811
    assert client.post("/plano/cancelar", headers=auth).status_code == 404  # Fundador: nada a cancelar
    _assinar(client)
    r = client.post("/plano/cancelar", headers=auth)
    assert r.status_code == 200 and "não será cobrado de novo" in r.json()["mensagem"]
    assert stripe_ligada["modify"] == {"api_key": "sk_test_falsa", "cancel_at_period_end": True}
    p = client.get("/plano", headers=auth).json()
    assert p["cancelamento_agendado"] and p["cancela_em"].startswith("2027")
    # Continua usando até o fim do período
    assert p["situacao"] == "ativa" and client.post("/pacientes", json={"nome": "Novo"}, headers=auth).status_code == 201

    r = client.post("/plano/reativar", headers=auth)
    assert r.status_code == 200 and stripe_ligada["modify"]["cancel_at_period_end"] is False
    assert not client.get("/plano", headers=auth).json()["cancelamento_agendado"]


def test_cancelamento_pelo_portal_da_stripe_aparece_no_app(client, auth, stripe_ligada):  # noqa: F811
    _assinar(client)
    sub = {**_sub("sub_1", "price_ess", "active"), "cancel_at_period_end": True}
    _evento(client, "customer.subscription.updated", sub)
    assert client.get("/plano", headers=auth).json()["cancelamento_agendado"]
    _evento(client, "customer.subscription.deleted", _sub("sub_1", "price_ess", "canceled"))
    p = client.get("/plano", headers=auth).json()
    assert p["situacao"] == "suspensa" and not p["cancelamento_agendado"]


def test_pedido_de_reembolso_vira_protocolo_e_nao_vaza(client, auth):
    r = client.post("/plano/reembolso", json={"motivo": "Cobrança em duplicidade"}, headers=auth)
    assert r.status_code == 201 and r.json()["id"] and r.json()["situacao"] == "aberto"
    assert client.post("/plano/reembolso", json={"motivo": "x"}, headers=auth).status_code == 422
    b = entrar(client, "bia@outro.com", "Clínica B")
    assert client.get("/plano/reembolsos", headers=b).json() == []
    assert len(client.get("/plano/reembolsos", headers=auth).json()) == 1
    assert [l["motivo"] for l in reembolsos()] == ["Cobrança em duplicidade"]
    responder_reembolso(r.json()["id"], "aprovado")
    assert reembolsos() == []
    assert client.get("/plano/reembolsos", headers=auth).json()[0]["situacao"] == "aprovado"


def test_rls_cobre_todas_as_tabelas_e_nao_roda_fora_do_postgres():
    tabelas = [t.name for t in Base.metadata.sorted_tables]
    cmds = comandos_rls(tabelas)
    for t in tabelas:
        assert f'ALTER TABLE public."{t}" ENABLE ROW LEVEL SECURITY' in cmds
        assert f'REVOKE ALL ON TABLE public."{t}" FROM anon, authenticated' in cmds
    assert {"paciente", "anamnese", "aceite_termos", "pedido_reembolso", "papel_usuario"} <= set(tabelas)
    assert proteger_tabelas(engine) == 0  # SQLite dos testes: nada a fazer


def test_cli_papel_recusa_valor_invalido(client, auth):
    import pytest

    with pytest.raises(ValueError):
        definir_papel("ana@consultorio.com", "admin")
    definir_plano("ana@consultorio.com", "fundador")
