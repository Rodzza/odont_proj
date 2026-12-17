"""IA: quem pode usar, quanto pode usar e o que a IA consegue fazer sozinha (revisão de 17/12/2026).

- Só o plano Clínica (ou Fundador) usa IA; Essencial/Profissional recebem 403 e o prontuário não é indexado.
- Secretária não usa a IA que lê prontuário (triagem, chat, resumo, anexos, busca), só a secretária de agenda.
- Cota diária por consultório (limite de custo): passou do limite, 429.
- A busca de paciente da secretária não trata % e _ como curinga.
"""
from app.cli import definir_plano
from app.config import settings
from app.ia import agentes, motor, vetores
from app.ia.vetores import TrechoVetor

from test_ia import Falso, paciente
from test_privacidade_lgpd import _secretaria


def test_plano_sem_ia_recebe_403_e_nao_indexa(client, auth, monkeypatch):
    monkeypatch.setattr(settings(), "anthropic_api_key", "chave-falsa")
    monkeypatch.setattr(settings(), "voyage_api_key", "chave-falsa")
    chamadas = []
    monkeypatch.setattr(vetores, "embeddings", lambda textos, tipo: chamadas.append(textos) or [[0.1] * vetores.DIM for _ in textos])
    definir_plano("ana@consultorio.com", "profissional")
    pid = paciente(client, auth)
    client.post(f"/pacientes/{pid}/evolucoes", headers=auth, json={"texto": "Reação à articaína."})
    assert chamadas == []  # nada do prontuário saiu para a Voyage
    for m, url, corpo in [
        ("POST", f"/ia/pacientes/{pid}/triagem", {"queixa": "dor de dente"}),
        ("POST", f"/ia/pacientes/{pid}/chat", {"pergunta": "alergias?"}),
        ("POST", f"/ia/pacientes/{pid}/resumo", {}),
        ("POST", "/ia/busca", {"pergunta": "quem tem alergia?"}),
        ("POST", "/ia/secretaria", {"mensagem": "agenda de amanhã"}),
        ("POST", "/ia/reindexar", {}),
    ]:
        r = client.request(m, url, headers=auth, json=corpo)
        assert r.status_code == 403 and "Clínica" in r.json()["detail"], (url, r.status_code)
    assert client.get("/ia/status", headers=auth).status_code == 200


def test_plano_clinica_indexa(client, auth, monkeypatch):
    monkeypatch.setattr(settings(), "voyage_api_key", "chave-falsa")
    monkeypatch.setattr(vetores, "embeddings", lambda textos, tipo: [[0.1] * vetores.DIM for _ in textos])
    definir_plano("ana@consultorio.com", "clinica")
    pid = paciente(client, auth)
    client.post(f"/pacientes/{pid}/evolucoes", headers=auth, json={"texto": "Reação à articaína."})
    from app.db import SessionLocal

    with SessionLocal() as db:
        assert db.query(TrechoVetor).filter_by(paciente_id=pid).count() == 1


def test_secretaria_nao_usa_ia_do_prontuario(client, auth, monkeypatch):
    monkeypatch.setattr(settings(), "anthropic_api_key", "chave-falsa")
    f = Falso()
    monkeypatch.setattr(motor, "rodar", f)
    pid = paciente(client, auth)
    sec = _secretaria(client, auth)
    for url, corpo in [
        (f"/ia/pacientes/{pid}/triagem", {"queixa": "dor de dente"}),
        (f"/ia/pacientes/{pid}/chat", {"pergunta": "alergias?"}),
        (f"/ia/pacientes/{pid}/resumo", {}),
        ("/ia/busca", {"pergunta": "quem tem alergia?"}),
        ("/ia/reindexar", {}),
    ]:
        assert client.post(url, headers=sec, json=corpo).status_code == 403, url
    assert client.get(f"/ia/pacientes/{pid}/analises", headers=sec).status_code == 403
    assert f.chamadas == []  # nada foi enviado ao Claude
    # A secretária de agenda continua liberada para ela
    f.respostas[None] = "Amanhã está livre às 10h."
    r = client.post("/ia/secretaria", headers=sec, json={"mensagem": "Tem horário amanhã?"})
    assert r.status_code == 200, r.text


def test_cota_diaria_da_ia(client, auth, monkeypatch):
    monkeypatch.setattr(settings(), "anthropic_api_key", "chave-falsa")
    monkeypatch.setattr(settings(), "ia_limite_diario", 2)
    f = Falso()
    f.respostas[agentes.Triagem] = agentes.Triagem(cor="verde", prazo="semana", motivo="ok", sinais_de_alerta=[], orientacao_paciente="ok")
    monkeypatch.setattr(motor, "rodar", f)
    pid = paciente(client, auth)
    for _ in range(2):
        assert client.post(f"/ia/pacientes/{pid}/triagem", headers=auth, json={"queixa": "dor de dente"}).status_code == 201
    r = client.post(f"/ia/pacientes/{pid}/triagem", headers=auth, json={"queixa": "dor de dente"})
    assert r.status_code == 429 and "Limite diário" in r.json()["detail"]
    assert len(f.chamadas) == 2  # a terceira nem chegou ao Claude


def test_busca_da_secretaria_nao_usa_curinga(client, auth):
    from app.db import SessionLocal
    from app.ia.secretaria import Ferramentas
    from app.models import Usuario

    paciente(client, auth)
    with SessionLocal() as db:
        f = Ferramentas(db, db.query(Usuario).first())
        assert "Nenhum paciente" in f.buscar_paciente("%")
        assert "Nenhum paciente" in f.buscar_paciente("_")
        assert "Maria da Silva" in f.buscar_paciente("MARIA")
