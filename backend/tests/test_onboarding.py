from app.cli import funil

from conftest import entrar

COMPLETAS = {
    "papel": "dono", "objetivo": "faltas", "detalhe": "confirma_nao_vem", "evitar": ["agenda_vazia", "inadimplencia"],
    "cadeiras": "2_3", "atendimentos": "50_100", "como_agenda": "whatsapp_papel",
}


def test_comeca_vazio_e_aparece_no_primeiro_acesso(client, auth):
    r = client.get("/onboarding", headers=auth).json()
    assert r["mostrar"] is True and r["concluido"] is False and r["etapa"] == "acolhimento"
    assert r["respostas"]["papel"] is None and r["respostas"]["evitar"] == []


def test_salva_cada_resposta_e_volta_de_onde_parou(client, auth):
    client.put("/onboarding", json={"respostas": {"papel": "dentista"}, "etapa": "objetivo"}, headers=auth)
    r = client.get("/onboarding", headers=auth).json()
    assert r["respostas"]["papel"] == "dentista" and r["etapa"] == "objetivo"
    # Voltar e mudar a resposta: o objetivo novo invalida a pergunta da tela 4 do objetivo antigo
    client.put("/onboarding", json={"respostas": {"papel": "dentista", "objetivo": "faltas", "detalhe": "sem_avisar"}}, headers=auth)
    r = client.put("/onboarding", json={"respostas": {"papel": "dentista", "objetivo": "financeiro", "detalhe": "sem_avisar"}}, headers=auth)
    assert r.status_code == 422
    r = client.put("/onboarding", json={"respostas": {"papel": "dentista", "objetivo": "financeiro", "detalhe": "repasses"}}, headers=auth)
    assert r.status_code == 200 and r.json()["respostas"]["detalhe"] == "repasses"


def test_valida_as_opcoes(client, auth):
    for ruim in (
        {"papel": "chefe"},
        {"evitar": ["agenda_vazia", "retrabalho", "inadimplencia"]},  # até 2
        {"evitar": ["retrabalho", "retrabalho"]},
        {"detalhe": "sem_avisar"},  # sem objetivo
        {"campo_novo": 1},
    ):
        assert client.put("/onboarding", json={"respostas": ruim}, headers=auth).status_code == 422, ruim


def test_plano_so_com_tudo_respondido_e_teste_depois_do_plano(client, auth):
    assert client.post("/onboarding/teste", headers=auth).status_code == 409
    client.put("/onboarding", json={"respostas": {"papel": "dono"}}, headers=auth)
    assert client.put("/onboarding", json={"etapa": "plano"}, headers=auth).status_code == 422
    client.put("/onboarding", json={"respostas": COMPLETAS, "etapa": "plano"}, headers=auth)
    r = client.get("/onboarding", headers=auth).json()
    assert r["concluido"] is True and r["teste_iniciado_em"] is None

    t = client.post("/onboarding/teste", headers=auth).json()
    assert t["etapa"] == "agenda" and t["teste_ate"] > t["teste_iniciado_em"]
    # Clicar de novo não renova o prazo
    assert client.post("/onboarding/teste", headers=auth).json()["teste_ate"] == t["teste_ate"]


def test_configuracao_equipe_e_saida_do_fluxo(client, auth):
    equipe = [{"nome": "  Bia   Souza ", "funcao": "secretaria", "email": "BIA@X.COM"}, {"nome": "Dr. Caio", "funcao": "dentista"}]
    r = client.put("/onboarding", json={"equipe": equipe, "config_feita": ["agenda", "equipe"]}, headers=auth).json()
    assert r["equipe"][0] == {"nome": "Bia Souza", "funcao": "secretaria", "email": "bia@x.com"}
    assert r["equipe"][1]["email"] is None
    assert r["config_feita"] == ["agenda", "equipe"]
    assert client.put("/onboarding", json={"equipe": [{"nome": "X", "funcao": "secretaria", "email": "nao-e-email"}]}, headers=auth).status_code == 422
    assert client.put("/onboarding", json={"config_feita": ["outra"]}, headers=auth).status_code == 422
    r = client.put("/onboarding", json={"etapa": "fim"}, headers=auth).json()
    assert r["mostrar"] is False


def test_primeira_vitoria_exige_consulta_confirmada(client, auth):
    assert client.post("/onboarding/vitoria", headers=auth).status_code == 409
    pid = client.post("/pacientes", json={"nome": "Maria", "telefone": "91988887777"}, headers=auth).json()["id"]
    cid = client.post("/consultas", json={"paciente_id": pid, "inicio": "2026-12-11T09:00", "duracao_min": 30}, headers=auth).json()["id"]
    assert client.post("/onboarding/vitoria", headers=auth).status_code == 409
    client.patch(f"/consultas/{cid}/status", json={"status": "confirmada"}, headers=auth)
    r = client.post("/onboarding/vitoria", headers=auth)
    assert r.status_code == 200 and r.json()["primeira_vitoria_em"]


def test_perfil_e_do_consultorio_nao_do_usuario(client, auth):
    client.put("/onboarding", json={"respostas": {"papel": "dono"}, "etapa": "objetivo"}, headers=auth)
    outro = entrar(client, "bia@outro.com", "Clínica B")
    assert client.get("/onboarding", headers=outro).json()["respostas"]["papel"] is None


def test_funil_por_objetivo(client, auth):
    client.put("/onboarding", json={"respostas": COMPLETAS, "etapa": "plano"}, headers=auth)
    client.post("/onboarding/teste", headers=auth)
    outro = entrar(client, "bia@outro.com", "Clínica B")
    client.put("/onboarding", json={"respostas": {"papel": "gerente", "objetivo": "financeiro"}}, headers=outro)
    linhas = {l["objetivo"]: l for l in funil()}
    assert linhas["faltas"] == {"objetivo": "faltas", "comecaram": 1, "viram_plano": 1, "teste": 1, "configuraram": 0, "vitoria": 0, "pagantes": 0}
    assert linhas["financeiro"]["comecaram"] == 1 and linhas["financeiro"]["viram_plano"] == 0
