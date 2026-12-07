"""Ciclo 4: CORS só libera o front configurado; origem estranha não recebe permissão."""
from conftest import entrar


def test_origem_desconhecida_nao_recebe_acao(client):
    r = client.options("/pacientes", headers={"Origin": "https://evil.example", "Access-Control-Request-Method": "GET"})
    assert "access-control-allow-origin" not in {k.lower() for k in r.headers}


def test_front_configurado_e_liberado(client):
    # conftest sobe com FRONTEND_URL padrão http://localhost:5173
    r = client.options("/pacientes", headers={"Origin": "http://localhost:5173", "Access-Control-Request-Method": "GET"})
    assert r.headers.get("access-control-allow-origin") == "http://localhost:5173"


def test_resposta_nao_vaza_credenciais_no_cors(client):
    a = entrar(client)
    r = client.get("/auth/eu", headers={**a, "Origin": "http://localhost:5173"})
    assert r.headers.get("access-control-allow-credentials") in (None, "false")
