"""Secretária vê o financeiro (quem está devendo) e lembra o paciente; alterar valores só com
autorização do dentista (pedido do Rodrigo, 17/12/2026). Conferido no SERVIDOR."""
from datetime import date

from test_privacidade_lgpd import _secretaria


def _orcamento_aprovado(client, auth):
    pid = client.post("/pacientes", json={"nome": "Maria Souza", "telefone": "91988887777"}, headers=auth).json()["id"]
    orc = client.post(f"/pacientes/{pid}/orcamentos", json={"itens": [{"descricao": "Restauração", "valor": 20000}]}, headers=auth).json()
    apr = client.post(f"/orcamentos/{orc['id']}/aprovar", json={"parcelas": 2, "primeiro_vencimento": date.today().isoformat()}, headers=auth).json()
    return pid, orc["id"], apr["parcelas"]


def test_secretaria_ve_mas_nao_altera_sem_autorizacao(client, auth):
    pid, orc, parcelas = _orcamento_aprovado(client, auth)
    sec = _secretaria(client, auth)
    hoje = date.today().isoformat()
    # Vê: contas a receber, orçamentos do paciente, tabela de preços
    r = client.get(f"/financeiro?de={hoje}&ate={hoje}", headers=sec)
    assert r.status_code == 200 and r.json()["contas"][0]["paciente_nome"] == "Maria Souza"
    assert client.get(f"/pacientes/{pid}/orcamentos", headers=sec).status_code == 200
    proc = client.get("/procedimentos", headers=sec).json()[0]
    assert client.get("/permissoes/secretaria", headers=sec).json() == {"altera_financeiro": False}
    # Não altera
    bloqueadas = [
        ("POST", f"/parcelas/{parcelas[0]['id']}/pagar", {"forma": "pix", "pago_em": hoje}),
        ("POST", "/procedimentos", {"nome": "Faceta", "valor": 1}),
        ("PUT", f"/procedimentos/{proc['id']}", {"nome": proc["nome"], "valor": 1, "ativo": True}),
        ("POST", f"/pacientes/{pid}/orcamentos", {"itens": [{"descricao": "X", "valor": 1}]}),
        ("POST", f"/orcamentos/{orc}/cancelar", None),
    ]
    for m, url, corpo in bloqueadas:
        r = client.request(m, url, headers=sec, json=corpo)
        assert r.status_code == 403 and "autorização do dentista" in r.json()["detail"], (url, r.status_code)
    # Nem se dar a permissão sozinha
    assert client.put("/permissoes/secretaria", json={"altera_financeiro": True}, headers=sec).status_code == 403
    assert client.get(f"/financeiro?de={hoje}&ate={hoje}", headers=auth).json()["recebido_periodo"] == 0


def test_dentista_autoriza_e_depois_bloqueia(client, auth):
    _, _, parcelas = _orcamento_aprovado(client, auth)
    sec = _secretaria(client, auth)
    hoje = date.today().isoformat()
    assert client.put("/permissoes/secretaria", json={"altera_financeiro": True}, headers=auth).json() == {"altera_financeiro": True}
    assert client.post(f"/parcelas/{parcelas[0]['id']}/pagar", json={"forma": "pix", "pago_em": hoje}, headers=sec).status_code == 200
    assert client.put("/permissoes/secretaria", json={"altera_financeiro": False}, headers=auth).status_code == 200
    r = client.post(f"/parcelas/{parcelas[0]['id']}/estornar", json={"motivo": "Lançado errado na parcela"}, headers=sec)
    assert r.status_code == 403
    # O dentista nunca é bloqueado
    assert client.post(f"/parcelas/{parcelas[0]['id']}/estornar", json={"motivo": "Lançado errado na parcela"}, headers=auth).status_code == 200


def test_permissao_e_por_consultorio(client, auth):
    from conftest import entrar

    client.put("/permissoes/secretaria", json={"altera_financeiro": True}, headers=auth)
    b = entrar(client, "bia@outro.com", "Clínica B")
    assert client.get("/permissoes/secretaria", headers=b).json() == {"altera_financeiro": False}
    assert client.put("/permissoes/secretaria", json={"altera_financeiro": True, "clinica_id": 1}, headers=b).status_code == 422


def test_painel_da_secretaria_so_leitura_sem_autorizacao(client, auth):
    """PR 11: valor/receber da consulta, despesas e materiais seguem a mesma autorização."""
    sec = _secretaria(client, auth)
    hoje = date.today().isoformat()
    pid = client.post("/pacientes", json={"nome": "Maria Souza"}, headers=auth).json()["id"]
    cid = client.post("/consultas", json={"paciente_id": pid, "inicio": f"{hoje}T10:00", "duracao_min": 30, "status": "confirmada"}, headers=auth).json()["id"]
    assert client.get("/painel", headers=sec).status_code == 200
    assert client.get(f"/consultas/{cid}/valor", headers=sec).status_code == 200
    for m, url, corpo in [
        ("PUT", f"/consultas/{cid}/valor", {"valor": 100}),
        ("POST", f"/consultas/{cid}/receber", {"forma": "pix", "pago_em": hoje}),
        ("POST", "/despesas", {"descricao": "Luz", "categoria": "contas", "valor": 100, "data": hoje}),
        ("POST", "/materiais", {"nome": "Resina", "custo": 100}),
    ]:
        assert client.request(m, url, headers=sec, json=corpo).status_code == 403, url
    client.put("/permissoes/secretaria", json={"altera_financeiro": True}, headers=auth)
    assert client.put(f"/consultas/{cid}/valor", headers=sec, json={"valor": 100}).status_code == 200
    assert client.post("/despesas", headers=sec, json={"descricao": "Luz", "categoria": "contas", "valor": 100, "data": hoje}).status_code == 201
