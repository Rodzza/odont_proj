from datetime import date, timedelta

from conftest import entrar

from app.routers.gestao import casar_procedimento


class P:
    def __init__(self, id, nome, ativo=True):
        self.id, self.nome, self.ativo = id, nome, ativo


def test_casa_procedimento_da_agenda_com_a_tabela():
    procs = [P(1, "Tratamento de canal"), P(2, "Limpeza (profilaxia)"), P(3, "Restauração em resina"), P(4, "Coroa", ativo=False)]
    assert casar_procedimento("Canal", procs).id == 1
    assert casar_procedimento("limpeza", procs).id == 2
    assert casar_procedimento("Restauracao", procs).id == 3
    assert casar_procedimento("Coroa", procs) is None
    assert casar_procedimento("Retorno", procs) is None
    assert casar_procedimento(None, procs) is None


def _mes(d: date) -> str:
    return f"{d:%Y-%m}"


def _paciente(client, auth, nome="Maria da Silva"):
    return client.post("/pacientes", json={"nome": nome}, headers=auth).json()["id"]


def _consulta(client, auth, pid, dia: date, hora="09:00", procedimento="Limpeza", status="agendada"):
    r = client.post("/consultas", headers=auth, json={"paciente_id": pid, "inicio": f"{dia}T{hora}", "duracao_min": 30, "procedimento": procedimento, "status": status})
    assert r.status_code == 201, r.text
    return r.json()["id"]


def _proc(client, auth, nome_parte, valor):
    p = next(p for p in client.get("/procedimentos", headers=auth).json() if nome_parte in p["nome"])
    client.put(f"/procedimentos/{p['id']}", headers=auth, json={"nome": p["nome"], "valor": valor})
    return p["id"]


def _dia_futuro_no_mes() -> date:
    hoje = date.today()
    fim = (hoje.replace(day=28) + timedelta(days=4)).replace(day=1) - timedelta(days=1)
    return hoje if hoje == fim else hoje + timedelta(days=1)


def test_despesas_avulsas_e_recorrentes(client, auth):
    hoje = date.today()
    ini = hoje.replace(day=1)
    anterior = ini - timedelta(days=1)
    client.post("/despesas", headers=auth, json={"descricao": "Aluguel", "categoria": "aluguel", "valor": 150000, "data": str(anterior.replace(day=5)), "recorrente": True})
    client.post("/despesas", headers=auth, json={"descricao": "Conserto", "categoria": "equipamento", "valor": 30000, "data": str(anterior)})
    r = client.post("/despesas", headers=auth, json={"descricao": "Luz", "categoria": "contas", "valor": 20000, "data": str(hoje)})
    assert r.status_code == 201
    assert client.post("/despesas", headers=auth, json={"descricao": "X", "categoria": "nada", "valor": 1, "data": str(hoje)}).status_code == 422

    do_mes = client.get(f"/despesas?mes={_mes(hoje)}", headers=auth).json()
    assert sorted(d["descricao"] for d in do_mes) == ["Aluguel", "Luz"]

    # Encerrar a recorrente neste mês: some daqui pra frente, continua no mês anterior.
    aluguel = next(d for d in do_mes if d["recorrente"])
    assert client.post(f"/despesas/{aluguel['id']}/excluir?mes={_mes(hoje)}", headers=auth).status_code == 204
    assert [d["descricao"] for d in client.get(f"/despesas?mes={_mes(hoje)}", headers=auth).json()] == ["Luz"]
    assert sorted(d["descricao"] for d in client.get(f"/despesas?mes={_mes(anterior)}", headers=auth).json()) == ["Aluguel", "Conserto"]


def test_compra_de_material_soma_estoque_e_lanca_despesa(client, auth):
    m = client.post("/materiais", headers=auth, json={"nome": "Resina A2", "unidade": "g", "custo": 0, "estoque": 2, "estoque_minimo": 4}).json()
    r = client.post(f"/materiais/{m['id']}/compra", headers=auth, json={"quantidade": 8, "valor_total": 16000, "data": str(date.today())})
    assert r.status_code == 200
    assert (r.json()["estoque"], r.json()["custo"]) == (10, 2000)
    despesas = client.get("/despesas", headers=auth).json()
    assert [(d["categoria"], d["valor"]) for d in despesas] == [("material", 16000)]


def test_ficha_tecnica_e_isolamento(client, auth):
    resina = client.post("/materiais", headers=auth, json={"nome": "Resina", "unidade": "g", "custo": 2000}).json()
    anest = client.post("/materiais", headers=auth, json={"nome": "Anestésico", "unidade": "tubete", "custo": 350}).json()
    pid = _proc(client, auth, "Restauração", 20000)
    r = client.put(f"/procedimentos/{pid}/materiais", headers=auth, json=[{"material_id": resina["id"], "quantidade": 0.5}, {"material_id": anest["id"], "quantidade": 2}])
    assert r.status_code == 200, r.text
    assert sum(i["custo"] for i in r.json()) == 1000 + 700
    assert client.put(f"/procedimentos/{pid}/materiais", headers=auth, json=[{"material_id": resina["id"], "quantidade": 1}] * 2).status_code == 422

    outro = entrar(client, email="beto@outro.com", clinica="Outro")
    assert client.get(f"/procedimentos/{pid}/materiais", headers=outro).status_code == 404
    assert client.put(f"/materiais/{resina['id']}", headers=outro, json={"nome": "x1", "custo": 1}).status_code == 404
    assert client.get("/materiais", headers=outro).json() == []


def test_painel_previsao_atualiza_quando_consulta_confirma(client, auth):
    dia = _dia_futuro_no_mes()
    mes = _mes(dia)
    _proc(client, auth, "Limpeza", 18000)
    pac = _paciente(client, auth)
    cid = _consulta(client, auth, pac, dia, procedimento="Limpeza")

    p = client.get(f"/painel?mes={mes}", headers=auth).json()
    assert (p["a_receber_consultas"], p["pode_entrar"], p["previsao"]) == (0, 18000, 0)
    assert p["consultas"][0]["origem"] == "tabela"

    client.patch(f"/consultas/{cid}/status", headers=auth, json={"status": "confirmada"})
    p = client.get(f"/painel?mes={mes}", headers=auth).json()
    assert (p["a_receber_consultas"], p["pode_entrar"], p["previsao"]) == (18000, 0, 18000)

    # Valor combinado diferente da tabela.
    v = client.put(f"/consultas/{cid}/valor", headers=auth, json={"valor": 15000}).json()
    assert (v["valor"], v["origem"]) == (15000, "definido")

    # Recebeu: sai do "a receber" e entra no "recebido"; a previsão do mês não muda.
    r = client.post(f"/consultas/{cid}/receber", headers=auth, json={"forma": "pix", "pago_em": str(date.today())})
    assert r.status_code == 200, r.text
    assert client.post(f"/consultas/{cid}/receber", headers=auth, json={"forma": "pix", "pago_em": str(date.today())}).status_code == 409
    assert client.put(f"/consultas/{cid}/valor", headers=auth, json={"valor": 1}).status_code == 409
    p = client.get(f"/painel?mes={_mes(date.today())}", headers=auth).json()
    assert p["recebido_consultas"] == 15000

    # Cancelada não conta.
    cid2 = _consulta(client, auth, pac, dia, hora="10:00", procedimento="Limpeza", status="confirmada")
    client.patch(f"/consultas/{cid2}/status", headers=auth, json={"status": "cancelada"})
    p = client.get(f"/painel?mes={mes}", headers=auth).json()
    assert len(p["consultas"]) == 1


def test_paciente_em_tratamento_nao_conta_duas_vezes(client, auth):
    dia = _dia_futuro_no_mes()
    _proc(client, auth, "Restauração", 20000)
    pac = _paciente(client, auth)
    o = client.post(f"/pacientes/{pac}/orcamentos", headers=auth, json={"itens": [{"descricao": "Restauração", "dente": 16, "valor": 20000}]}).json()
    client.post(f"/orcamentos/{o['id']}/aprovar", headers=auth, json={"parcelas": 1, "primeiro_vencimento": str(dia)})
    _consulta(client, auth, pac, dia, procedimento="Restauração", status="confirmada")
    p = client.get(f"/painel?mes={_mes(dia)}", headers=auth).json()
    assert p["consultas"][0]["origem"] == "orcamento"
    assert (p["a_receber_consultas"], p["a_receber_parcelas"]) == (0, 20000)


def test_painel_materiais_a_comprar_e_preco_viavel(client, auth):
    dia = _dia_futuro_no_mes()
    mes = _mes(dia)
    resina = client.post("/materiais", headers=auth, json={"nome": "Resina", "unidade": "g", "custo": 2000, "estoque": 1, "estoque_minimo": 2}).json()
    client.post("/materiais", headers=auth, json={"nome": "Luva", "unidade": "par", "custo": 100, "estoque": 50, "estoque_minimo": 10})
    proc = _proc(client, auth, "Restauração", 10000)
    client.put(f"/procedimentos/{proc}/materiais", headers=auth, json=[{"material_id": resina["id"], "quantidade": 1}])
    client.post("/despesas", headers=auth, json={"descricao": "Aluguel", "categoria": "aluguel", "valor": 400000, "data": f"{mes}-01", "recorrente": True})
    pac = _paciente(client, auth)
    for h in ("09:00", "10:00", "11:00"):
        _consulta(client, auth, pac, dia, hora=h, procedimento="Restauração", status="confirmada")

    p = client.get(f"/painel?mes={mes}&margem=20&atendimentos=100", headers=auth).json()
    assert p["material_previsto"] == 3 * 2000
    assert p["despesas"] == p["despesas_fixas"] == 400000
    assert p["saldo_previsto"] == 3 * 10000 - 400000
    # 3 de consumo + 2 de mínimo - 1 em estoque = comprar 4; luva está ok.
    assert [(c["nome"], c["comprar"], c["custo_estimado"]) for c in p["comprar"]] == [("Resina", 4, 8000)]

    rest = next(x for x in p["precos"] if x["procedimento_id"] == proc)
    # material 20,00 + fixo 4000,00/100 = 40,00 -> mínimo 60,00; com 20% de margem = 75,00
    assert (rest["custo_material"], rest["custo_fixo"], rest["minimo"], rest["sugerido"]) == (2000, 4000, 6000, 7500)
    assert rest["margem_atual"] == 40.0
    assert rest["tem_ficha"] is True

    # Sem informar atendimentos, divide pelas consultas do mês.
    p = client.get(f"/painel?mes={mes}", headers=auth).json()
    assert p["atendimentos_base"] == 3


def test_mes_invalido(client, auth):
    assert client.get("/painel?mes=2026-13", headers=auth).status_code == 422
    assert client.get("/painel?mes=abc", headers=auth).status_code == 422


def test_painel_e_materiais_exigem_plano_profissional(client, auth):
    """Painel financeiro, despesas e materiais = plano Profissional (ou acima); valor da consulta é de todo plano."""
    from app.cli import definir_plano

    hoje = date.today()
    pid = _paciente(client, auth)
    cid = _consulta(client, auth, pid, hoje)
    definir_plano("ana@consultorio.com", "essencial")
    for m, url, corpo in [
        ("GET", "/painel", None), ("GET", "/despesas", None), ("GET", "/materiais", None),
        ("POST", "/despesas", {"descricao": "Luz", "categoria": "contas", "valor": 100, "data": str(hoje)}),
        ("POST", "/materiais", {"nome": "Resina", "custo": 100}),
    ]:
        r = client.request(m, url, headers=auth, json=corpo)
        assert r.status_code == 403 and "Profissional" in r.json()["detail"], (url, r.status_code)
    assert client.put(f"/consultas/{cid}/valor", headers=auth, json={"valor": 15000}).status_code == 200
    definir_plano("ana@consultorio.com", "profissional")
    assert client.get("/painel", headers=auth).status_code == 200
    assert client.post("/materiais", headers=auth, json={"nome": "Resina", "custo": 100}).status_code == 201


def test_painel_nao_soma_dinheiro_de_outro_consultorio(client, auth):
    hoje = date.today()
    pid = _paciente(client, auth)
    cid = _consulta(client, auth, pid, hoje, status="confirmada")
    client.put(f"/consultas/{cid}/valor", headers=auth, json={"valor": 987654})
    client.post("/despesas", headers=auth, json={"descricao": "Aluguel", "categoria": "aluguel", "valor": 555555, "data": str(hoje)})
    b = entrar(client, "bia@outro.com", "Clínica B")
    r = client.get(f"/painel?mes={_mes(hoje)}", headers=b)
    assert r.status_code == 200
    assert "987654" not in r.text and "555555" not in r.text


def test_encerrar_despesa_de_novo_nao_volta_meses(client, auth):
    hoje = date.today().replace(day=1)
    jan = date(hoje.year - 1, 1, 5)
    d = client.post("/despesas", headers=auth, json={"descricao": "Aluguel", "categoria": "aluguel", "valor": 100000, "data": str(jan), "recorrente": True}).json()
    assert client.post(f"/despesas/{d['id']}/excluir?mes={jan.year}-03", headers=auth).status_code == 204
    assert client.post(f"/despesas/{d['id']}/excluir?mes={jan.year}-07", headers=auth).status_code == 204
    assert client.get(f"/despesas?mes={jan.year}-05", headers=auth).json() == []  # continua encerrada desde março


def test_limpar_valor_volta_para_tabela_e_recebido_entra_no_resumo(client, auth):
    hoje = date.today()
    pid = _paciente(client, auth)
    _proc(client, auth, "Limpeza", 18000)
    cid = _consulta(client, auth, pid, hoje, status="confirmada")
    assert client.put(f"/consultas/{cid}/valor", headers=auth, json={"valor": 15000}).json()["origem"] == "definido"
    r = client.post(f"/consultas/{cid}/valor/limpar", headers=auth).json()
    assert r["origem"] == "tabela" and r["valor"] == 18000
    client.post(f"/consultas/{cid}/receber", headers=auth, json={"forma": "pix", "pago_em": str(hoje)})
    assert client.post(f"/consultas/{cid}/valor/limpar", headers=auth).status_code == 409  # paga: estorne antes
    res = client.get(f"/financeiro?de={hoje.replace(day=1)}&ate={hoje}", headers=auth).json()
    assert res["recebido_periodo"] == 18000 and res["por_forma"] == {"pix": 18000}
