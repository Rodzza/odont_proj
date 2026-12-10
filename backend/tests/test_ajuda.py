from datetime import date, datetime
from zoneinfo import ZoneInfo

from conftest import entrar


def test_tour_aparece_no_primeiro_acesso_e_some_depois_de_visto(client, auth):
    assert client.get("/ajuda", headers=auth).json() == {"tour_visto": False}
    assert client.post("/ajuda/tour", headers=auth).json() == {"tour_visto": True}
    assert client.post("/ajuda/tour", headers=auth).status_code == 200  # de novo não quebra
    assert client.get("/ajuda", headers=auth).json() == {"tour_visto": True}


def test_tour_e_por_usuario(client, auth):
    client.post("/ajuda/tour", headers=auth)
    outro = entrar(client, "bia@outro.com", "Clínica B")
    assert client.get("/ajuda", headers=outro).json() == {"tour_visto": False}


def test_valor_do_mes_conta_so_o_consultorio_e_o_mes(client, auth):
    hoje = datetime.now(ZoneInfo("America/Belem")).date()
    dia = f"{hoje.isoformat()}T09:00"
    pid = client.post("/pacientes", json={"nome": "Maria"}, headers=auth).json()["id"]
    c1 = client.post("/consultas", json={"paciente_id": pid, "inicio": dia, "duracao_min": 30}, headers=auth).json()["id"]
    c2 = client.post("/consultas", json={"paciente_id": pid, "inicio": f"{hoje.isoformat()}T10:00", "duracao_min": 30}, headers=auth).json()["id"]
    c3 = client.post("/consultas", json={"paciente_id": pid, "inicio": f"{hoje.isoformat()}T11:00", "duracao_min": 30}, headers=auth).json()["id"]
    client.patch(f"/consultas/{c1}/status", json={"status": "confirmada"}, headers=auth)
    client.patch(f"/consultas/{c2}/status", json={"status": "faltou"}, headers=auth)
    client.patch(f"/consultas/{c3}/status", json={"status": "cancelada"}, headers=auth)
    orc = client.post(f"/pacientes/{pid}/orcamentos", json={"itens": [{"descricao": "Restauração", "valor": 10000, "quantidade": 2}]}, headers=auth).json()
    apr = client.post(f"/orcamentos/{orc['id']}/aprovar", json={"parcelas": 2, "primeiro_vencimento": date.today().isoformat()}, headers=auth).json()
    client.post(f"/parcelas/{apr['parcelas'][0]['id']}/pagar", json={"forma": "pix", "pago_em": hoje.isoformat()}, headers=auth)

    v = client.get("/ajuda/valor", headers=auth).json()
    assert v["mes"] == hoje.strftime("%Y-%m")
    assert v["consultas"] == 2  # cancelada não conta
    assert v["confirmadas"] == 1
    assert v["faltas"] == 1
    assert v["pacientes_novos"] == 1
    assert v["orcamentos_aprovados"] == 1
    assert v["valor_aprovado"] == 20000
    assert v["pagamentos"] == 1 and v["recebido"] == 10000
    assert v["minutos_poupados"] == 2 * 4 + 1 * 3 + 1 * 5

    outro = entrar(client, "bia@outro.com", "Clínica B")
    vb = client.get("/ajuda/valor", headers=outro).json()
    assert vb["consultas"] == vb["recebido"] == vb["pacientes_novos"] == vb["minutos_poupados"] == 0
