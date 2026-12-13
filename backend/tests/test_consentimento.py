"""Assinatura do paciente na evolução e TCLE: modelo por consultório, versões e imutabilidade."""
import base64
from datetime import date

from app.db import SessionLocal
from app.models import Auditoria, Evolucao, TermoConsentimento

PNG = b"\x89PNG\r\n\x1a\n" + b"\x00\x00\x00\rIHDR" + (600).to_bytes(4, "big") + (200).to_bytes(4, "big") + b"\x08\x06\x00\x00\x00" + b"\x00" * 40


def _ass(**extra):
    return {"imagem": "data:image/png;base64," + base64.b64encode(PNG).decode(), "nome_assinante": "Maria da Silva", "confirmo": True, **extra}


def _paciente(client, auth, **extra):
    return client.post("/pacientes", json={"nome": "Maria da Silva", "cpf": "52998224725", "nascimento": "1990-05-04", **extra}, headers=auth).json()["id"]


def test_assinar_evolucao_guarda_evidencias_e_nao_refaz(client, auth):
    pid = _paciente(client, auth)
    evo = client.post(f"/pacientes/{pid}/evolucoes", json={"texto": "Restauração classe II no 16", "dentes": [16]}, headers=auth).json()["id"]
    r = client.post(f"/evolucoes/{evo}/assinatura", json=_ass(), headers={**auth, "User-Agent": "Tablet da recepcao"})
    assert r.status_code == 201, r.text
    a = r.json()
    assert a["nome_assinante"] == "Maria da Silva" and a["assinante"] == "paciente"
    assert a["registrado_por"] == "Dra. Ana" and a["aparelho"] == "Tablet da recepcao" and a["ip"]
    assert len(a["hash_conteudo"]) == 64 and len(a["hash_imagem"]) == 64 and a["integro"] is True
    assert "procedimento" in a["declaracao"]

    lista = client.get(f"/pacientes/{pid}/evolucoes", headers=auth).json()
    assert lista[0]["assinatura"]["id"] == a["id"] and lista[0]["assinatura"]["integro"] is True

    img = client.get(f"/assinaturas/{a['id']}/imagem", headers=auth)
    assert img.status_code == 200 and img.content == PNG and img.headers["content-type"] == "image/png"

    # Não se assina duas vezes
    assert client.post(f"/evolucoes/{evo}/assinatura", json=_ass(), headers=auth).status_code == 409

    with SessionLocal() as db:
        acoes = {(x.acao, x.entidade) for x in db.query(Auditoria)}
    assert ("assinar", "evolucao") in acoes and ("abrir", "assinatura") in acoes


def test_alteracao_no_banco_aparece_como_nao_integra(client, auth):
    pid = _paciente(client, auth)
    evo = client.post(f"/pacientes/{pid}/evolucoes", json={"texto": "Extração do 48"}, headers=auth).json()["id"]
    client.post(f"/evolucoes/{evo}/assinatura", json=_ass(), headers=auth)
    with SessionLocal() as db:  # alguém mexe direto no banco
        db.get(Evolucao, evo).texto = "Extração do 38"
        db.commit()
    assert client.get(f"/pacientes/{pid}/evolucoes", headers=auth).json()[0]["assinatura"]["integro"] is False


def test_assinatura_valida_imagem_e_confirmacao(client, auth):
    pid = _paciente(client, auth)
    evo = client.post(f"/pacientes/{pid}/evolucoes", json={"texto": "Profilaxia"}, headers=auth).json()["id"]
    url = f"/evolucoes/{evo}/assinatura"
    assert client.post(url, json=_ass(confirmo=False), headers=auth).status_code == 422
    assert client.post(url, json=_ass(imagem="data:image/jpeg;base64,/9j/4AAQ" + "A" * 40), headers=auth).status_code == 422
    assert client.post(url, json=_ass(imagem="data:image/png;base64,@@@" + "A" * 40), headers=auth).status_code == 422
    falso = base64.b64encode(b"GIF89a" + b"\x00" * 60).decode()
    assert client.post(url, json=_ass(imagem="data:image/png;base64," + falso), headers=auth).status_code == 422
    pequeno = PNG[:16] + (1).to_bytes(4, "big") + (1).to_bytes(4, "big") + PNG[24:]
    assert client.post(url, json=_ass(imagem="data:image/png;base64," + base64.b64encode(pequeno).decode()), headers=auth).status_code == 422
    assert client.post(url, json=_ass(nome_assinante="  "), headers=auth).status_code == 422
    # Responsável assina por menor
    r = client.post(url, json=_ass(assinante="responsavel", nome_assinante="João da Silva"), headers=auth)
    assert r.status_code == 201 and r.json()["assinante"] == "responsavel"


def test_finalizar_tratamento_devolve_a_evolucao_para_assinar(client, auth):
    pid = _paciente(client, auth)
    t = client.post(f"/pacientes/{pid}/tratamentos", json={"descricao": "Ajuste de placa", "dente": 21}, headers=auth).json()["id"]
    r = client.post(f"/tratamentos/{t}/finalizar", headers=auth).json()
    assert r["evolucao_id"]
    assert client.post(f"/evolucoes/{r['evolucao_id']}/assinatura", json=_ass(), headers=auth).status_code == 201


def test_modelo_padrao_personalizado_e_previa(client, auth):
    m = client.get("/termos/modelo", headers=auth).json()
    assert m["padrao"] is True and "{{paciente}}" in m["texto"] and "tratamentos" in m["campos"]

    pid = _paciente(client, auth, responsavel="João da Silva")
    orc = client.post(f"/pacientes/{pid}/orcamentos", json={"itens": [
        {"descricao": "Restauração", "dente": 16, "faces": "MO", "valor": 25000},
        {"descricao": "Limpeza", "valor": 15000, "quantidade": 2},
    ], "desconto": 5000}, headers=auth).json()["id"]

    p = client.get(f"/pacientes/{pid}/termos/previa", headers=auth).json()
    assert p["orcamento_id"] == orc  # sugere o orçamento em aberto
    assert "Maria da Silva" in p["texto"] and "529.982.247-25" in p["texto"] and "04/05/1990" in p["texto"]
    assert "Dra. Ana (CRO-PA 1234)" in p["texto"] and "Consultório Sorriso" in p["texto"] and "João da Silva" in p["texto"]
    assert "- Restauração (dente 16, faces MO)" in p["texto"] and "- 2x Limpeza" in p["texto"]
    assert "R$ 500,00" in p["texto"] and date.today().strftime("%d/%m/%Y") in p["texto"]
    assert "{{" not in p["texto"]

    r = client.put("/termos/modelo", json={"titulo": "TCLE de {{paciente}}", "texto": "Eu, {{paciente}}, autorizo: {{tratamentos}} {{campo_que_nao_existe}}"}, headers=auth)
    assert r.status_code == 200 and r.json()["padrao"] is False
    p = client.get(f"/pacientes/{pid}/termos/previa?orcamento_id={orc}", headers=auth).json()
    assert p["titulo"] == "TCLE de Maria da Silva"
    assert p["texto"].startswith("Eu, Maria da Silva, autorizo: - Restauração") and "{{campo_que_nao_existe}}" in p["texto"]

    # Sem orçamento: linhas em branco para preencher à mão
    pid2 = client.post("/pacientes", json={"nome": "Sem Plano"}, headers=auth).json()["id"]
    assert "____" in client.get(f"/pacientes/{pid2}/termos/previa", headers=auth).json()["texto"]
    # Orçamento de outro paciente não entra
    assert client.get(f"/pacientes/{pid2}/termos/previa?orcamento_id={orc}", headers=auth).status_code == 422


def test_termo_imutavel_com_versoes(client, auth):
    pid = _paciente(client, auth)
    corpo = {"titulo": "Termo de Consentimento", "texto": "Concordo com o tratamento de canal no dente 36."}
    v1 = client.post(f"/pacientes/{pid}/termos", json=corpo, headers=auth).json()
    assert v1["versao"] == 1 and v1["assinatura"] is None and v1["autor_cro"] == "CRO-PA 1234"

    # Não existe rota para editar termo: o texto gerado não muda
    assert client.put(f"/termos/{v1['id']}", json=corpo, headers=auth).status_code == 405

    v2 = client.post(f"/pacientes/{pid}/termos", json={**corpo, "texto": corpo["texto"] + " Com coroa.", "substitui_id": v1["id"]}, headers=auth).json()
    assert v2["versao"] == 2 and v2["substitui_id"] == v1["id"]
    # Não se assina a versão substituída nem se ramifica a partir dela
    assert client.post(f"/termos/{v1['id']}/assinatura", json=_ass(), headers=auth).status_code == 409
    assert client.post(f"/pacientes/{pid}/termos", json={**corpo, "substitui_id": v1["id"]}, headers=auth).status_code == 409

    a = client.post(f"/termos/{v2['id']}/assinatura", json=_ass(), headers=auth)
    assert a.status_code == 201 and "concordo" in a.json()["declaracao"]
    assert client.post(f"/termos/{v2['id']}/assinatura", json=_ass(), headers=auth).status_code == 409

    lista = client.get(f"/pacientes/{pid}/termos", headers=auth).json()
    assert [t["versao"] for t in lista] == [2, 1]
    assert lista[1]["substituido_por"] == v2["id"] and lista[0]["assinatura"]["integro"] is True
    t = client.get(f"/termos/{v2['id']}", headers=auth).json()
    assert t["texto"].endswith("Com coroa.") and t["assinatura"]["nome_assinante"] == "Maria da Silva"

    # Mexer no modelo não muda o termo já gerado
    client.put("/termos/modelo", json={"titulo": "Outro", "texto": "Outro texto bem diferente do anterior."}, headers=auth)
    assert client.get(f"/termos/{v2['id']}", headers=auth).json()["texto"] == t["texto"]

    # Adulteração direta no banco é detectada
    with SessionLocal() as db:
        db.get(TermoConsentimento, v2["id"]).texto = "Texto trocado"
        db.commit()
    assert client.get(f"/termos/{v2['id']}", headers=auth).json()["assinatura"]["integro"] is False


def test_termo_valida_orcamento_e_substituicao_de_outro_paciente(client, auth):
    pid = _paciente(client, auth)
    outro = client.post("/pacientes", json={"nome": "Outro"}, headers=auth).json()["id"]
    orc = client.post(f"/pacientes/{outro}/orcamentos", json={"itens": [{"descricao": "Exame", "valor": 100}]}, headers=auth).json()["id"]
    t_outro = client.post(f"/pacientes/{outro}/termos", json={"titulo": "Termo", "texto": "Texto com mais de vinte letras."}, headers=auth).json()["id"]
    corpo = {"titulo": "Termo", "texto": "Texto com mais de vinte letras."}
    assert client.post(f"/pacientes/{pid}/termos", json={**corpo, "orcamento_id": orc}, headers=auth).status_code == 422
    assert client.post(f"/pacientes/{pid}/termos", json={**corpo, "substitui_id": t_outro}, headers=auth).status_code == 422
