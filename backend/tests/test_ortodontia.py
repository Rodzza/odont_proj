from app.cli import ligar_modulo
from conftest import entrar

CLINICA = "Consultório Sorriso"


def paciente(client, auth):
    return client.post("/pacientes", json={"nome": "Maria Souza"}, headers=auth).json()["id"]


def test_sem_modulo_a_aba_nao_existe(client, auth):
    pid = paciente(client, auth)
    assert client.get("/modulos", headers=auth).json() == ["perio"]
    assert client.get(f"/pacientes/{pid}/orto", headers=auth).status_code == 404
    assert client.post(f"/pacientes/{pid}/orto", headers=auth, json={"aparelho": "autoligado"}).status_code == 404


def test_fluxo_completo_com_modulo(client, auth):
    ligar_modulo(CLINICA, "orto")
    assert client.get("/modulos", headers=auth).json() == ["orto", "perio"]
    pid = paciente(client, auth)
    r = client.post(f"/pacientes/{pid}/orto", headers=auth, json={"aparelho": "autoligado", "classe_angle": "II-1", "mensalidade": 18000, "dia_vencimento": 10})
    assert r.status_code == 201, r.text
    t = r.json()
    assert t["status"] == "planejado" and t["dentista"] == "Dra. Ana"

    r = client.post(f"/orto/{t['id']}/manutencoes", headers=auth, json={"data": "2026-10-01", "fio_superior": "NiTi 0.014", "proximo_retorno": "2026-11-01"})
    t = r.json()
    assert t["status"] == "ativo" and t["instalado_em"] == "2026-10-01"
    assert t["atrasado"] is True  # retorno de novembro já passou sem nova manutenção
    errada = t["manutencoes"][0]["id"]

    r = client.post(f"/orto/{t['id']}/manutencoes", headers=auth, json={"data": "2026-10-01", "fio_superior": "NiTi 0.016", "retifica_id": errada, "proximo_retorno": "2099-01-01"})
    t = r.json()
    assert len(t["manutencoes"]) == 2 and t["atrasado"] is False
    assert next(m for m in t["manutencoes"] if m["id"] == errada)["retificada_por"] is not None

    corpo = {**{k: t[k] for k in ("aparelho", "classe_angle", "mensalidade", "dia_vencimento")}, "status": "concluido"}
    assert client.put(f"/orto/{t['id']}", headers=auth, json=corpo).status_code == 422  # falta data de remoção
    r = client.put(f"/orto/{t['id']}", headers=auth, json={**corpo, "removido_em": "2026-12-01", "contencao": "3x3 fixa"})
    assert r.status_code == 200 and r.json()["contencao"] == "3x3 fixa"


def test_modulo_de_uma_clinica_nao_vaza_para_outra(client, auth):
    ligar_modulo(CLINICA, "orto")
    pid = paciente(client, auth)
    tid = client.post(f"/pacientes/{pid}/orto", headers=auth, json={"aparelho": "alinhador"}).json()["id"]
    outra = entrar(client, "bia@outro.com", "Outro Consultório")
    assert client.get("/modulos", headers=outra).json() == ["perio"]
    ligar_modulo("Outro Consultório", "orto")
    assert client.get(f"/orto/{tid}", headers=outra).status_code in (404, 405)
    assert client.post(f"/orto/{tid}/manutencoes", headers=outra, json={}).status_code == 404


def test_orto_exige_plano_clinica_e_perfil_dentista(client, auth):
    """Módulo ligado não basta: o plano precisa incluir ortodontia; e secretária não vê prontuário de orto."""
    from app.cli import definir_plano
    from test_privacidade_lgpd import _secretaria

    ligar_modulo(CLINICA, "orto")
    pid = paciente(client, auth)
    sec = _secretaria(client, auth)
    assert client.get(f"/pacientes/{pid}/orto", headers=sec).status_code == 403
    assert client.get("/modulos", headers=sec).status_code == 200  # a secretária ainda carrega as abas
    tid = client.post(f"/pacientes/{pid}/orto", headers=auth, json={"aparelho": "autoligado", "diagnostico": "Classe II"}).json()["id"]
    definir_plano("ana@consultorio.com", "profissional")
    r = client.post(f"/pacientes/{pid}/orto", headers=auth, json={"aparelho": "autoligado"})
    assert r.status_code == 403 and "Clínica" in r.json()["detail"]
    assert client.post(f"/orto/{tid}/manutencoes", headers=auth, json={}).status_code == 403
    # O histórico continua legível depois de trocar de plano (prontuário não some)
    assert client.get("/modulos", headers=auth).json() == ["orto", "perio"]
    r = client.get(f"/pacientes/{pid}/orto", headers=auth)
    assert r.status_code == 200 and r.json()[0]["diagnostico"] == "Classe II"


def test_editar_sem_mandar_campo_nao_apaga(client, auth):
    ligar_modulo(CLINICA, "orto")
    pid = paciente(client, auth)
    t = client.post(f"/pacientes/{pid}/orto", headers=auth, json={"aparelho": "autoligado", "diagnostico": "Classe II", "queixa": "Dentes tortos"}).json()
    client.post(f"/orto/{t['id']}/manutencoes", headers=auth, json={"data": "2026-10-01"})
    r = client.put(f"/orto/{t['id']}", headers=auth, json={"aparelho": "autoligado", "status": "concluido", "removido_em": "2026-12-01"})
    assert r.status_code == 200, r.text
    t = r.json()
    assert t["diagnostico"] == "Classe II" and t["queixa"] == "Dentes tortos" and t["instalado_em"] == "2026-10-01"


def test_mensalidade_absurda_recusada(client, auth):
    """cyberspecops 17/12: 10^12 centavos passava no SQLite (no Postgres estourava int4)."""
    ligar_modulo(CLINICA, "orto")
    pid = paciente(client, auth)
    assert client.post(f"/pacientes/{pid}/orto", headers=auth, json={"aparelho": "movel", "mensalidade": 10**12}).status_code == 422
    assert client.post(f"/pacientes/{pid}/orto", headers=auth, json={"aparelho": "movel", "mensalidade": 18000}).status_code == 201
