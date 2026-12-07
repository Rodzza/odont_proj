"""Ciclo 1: isolamento quando o id de outro consultório vem no CORPO (não na URL).
A varredura de rotas por path não cobre isso; aqui garantimos que referências cruzadas são recusadas."""
from conftest import entrar


def test_consulta_nao_referencia_paciente_de_outro(client):
    a = entrar(client)
    pa = client.post("/pacientes", json={"nome": "Secreto A", "telefone": "91988887777"}, headers=a).json()["id"]
    b = entrar(client, "bia@outro.com", "Clínica B")
    r = client.post("/consultas", json={"paciente_id": pa, "inicio": "2026-12-10T09:00", "duracao_min": 30}, headers=b)
    assert r.status_code == 422
    assert "Secreto A" not in r.text


def test_evolucao_nao_retifica_anotacao_de_outro(client):
    a = entrar(client)
    pa = client.post("/pacientes", json={"nome": "Secreto A", "telefone": "91988887777"}, headers=a).json()["id"]
    eva = client.post(f"/pacientes/{pa}/evolucoes", json={"texto": "Anotação secreta A"}, headers=a).json()["id"]
    b = entrar(client, "bia@outro.com", "Clínica B")
    pb = client.post("/pacientes", json={"nome": "Paciente B", "telefone": "91988887777"}, headers=b).json()["id"]
    r = client.post(f"/pacientes/{pb}/evolucoes", json={"texto": "x", "retifica_id": eva}, headers=b)
    assert r.status_code == 422
    assert "secreta A" not in r.text
    # a anotação de A continua intacta e invisível para B
    assert client.get(f"/pacientes/{pa}/evolucoes", headers=b).status_code in (403, 404)
