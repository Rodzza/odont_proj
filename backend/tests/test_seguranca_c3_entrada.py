"""Ciclo 3: validação de entrada, upload e busca (sem curinga do LIKE, sem mass assignment)."""
from conftest import entrar

PNG = b"\x89PNG\r\n\x1a\n" + b"\x00" * 64


def test_busca_nao_interpreta_curinga_do_like(client):
    a = entrar(client)
    for nome in ("Ana Maria", "Bruno Dias", "Carla 50%"):
        client.post("/pacientes", json={"nome": nome, "telefone": "91988887777"}, headers=a)
    # "%" e "_" são curingas do LIKE. Com autoescape viram texto: "%" NÃO lista todos,
    # só quem tem "%" no nome; "_" não casa com ninguém (antes da correção, "%" trazia os 3).
    so_pct = client.get("/pacientes", params={"busca": "%"}, headers=a).json()
    assert [p["nome"] for p in so_pct] == ["Carla 50%"]
    assert client.get("/pacientes", params={"busca": "_"}, headers=a).json() == []
    # busca normal por substring continua funcionando
    assert [p["nome"] for p in client.get("/pacientes", params={"busca": "ana"}, headers=a).json()] == ["Ana Maria"]


def test_mass_assignment_ignora_campos_do_servidor(client):
    a = entrar(client)
    r = client.post("/pacientes", json={"nome": "Fulano", "telefone": "91988887777", "clinica_id": 999, "id": 777, "arquivado": True}, headers=a)
    assert r.status_code == 201
    j = r.json()
    assert j["id"] != 777  # id é do servidor
    # criado na clínica do próprio usuário (aparece na lista de ativos)
    assert any(p["id"] == j["id"] for p in client.get("/pacientes", headers=a).json())


def test_upload_rejeita_svg_e_html_e_sanitiza_nome(client):
    a = entrar(client)
    pid = client.post("/pacientes", json={"nome": "Paciente", "telefone": "91988887777"}, headers=a).json()["id"]
    assert client.post(f"/pacientes/{pid}/anexos", files={"arquivo": ("x.svg", b"<svg onload=alert(1)>", "image/svg+xml")}, headers=a).status_code == 415
    assert client.post(f"/pacientes/{pid}/anexos", files={"arquivo": ("x.html", b"<html>", "text/html")}, headers=a).status_code == 415
    r = client.post(f"/pacientes/{pid}/anexos", files={"arquivo": ("../../etc/passwd", PNG, "image/png")}, headers=a)
    assert r.status_code == 201 and "/" not in r.json()["nome"]
    d = client.get(f"/anexos/{r.json()['id']}/arquivo", headers=a)
    assert d.headers["x-content-type-options"] == "nosniff" and d.headers["content-type"] == "image/png"
