"""Tela "Criar conta": validações, CNPJ na Receita (mockado), logo e isolamento entre consultórios."""
import httpx
import pytest

from app import documentos as docs
from app.cli import cro_pendentes, marcar_cro
from app.documentos import cnpj_valido, problema_no_whatsapp

CNPJ_OK = "11222333000181"  # dígitos válidos
CPF_OK = "52998224725"
PNG = b"\x89PNG\r\n\x1a\n" + b"\x00" * 64

RECEITA_ATIVA = {"ativo": True, "situacao": "Ativa", "razao_social": "SORRISO ODONTOLOGIA LTDA", "nome_fantasia": "Sorriso",
                 "cep": "66010000", "logradouro": "Rua Das Flores", "numero": "100", "complemento": "", "bairro": "Campina",
                 "cidade": "Belém", "uf": "PA"}


def corpo(**mudar):
    c = {
        "clinica": "Clínica Sorriso", "tipo_pessoa": "juridica", "documento": "11.222.333/0001-81", "cep": "66010-000",
        "logradouro": "Rua das Flores", "numero": "100", "complemento": "Sala 2", "bairro": "Campina", "cidade": "Belém",
        "uf": "PA", "dentista": "Dra. Ana Lima", "cro_uf": "PA", "cro_numero": "1234", "email": "ana@sorriso.com",
        "whatsapp": "(91) 98888-7777", "senha": "SenhaForte123", "aceite": True,
    }
    c.update(mudar)
    return c


@pytest.fixture
def receita(monkeypatch):
    resposta = {"v": RECEITA_ATIVA}

    def falsa(cnpj):
        v = resposta["v"]
        if isinstance(v, Exception):
            raise v
        return v

    monkeypatch.setattr(docs, "consultar_cnpj", falsa)
    return resposta


def test_digitos_cnpj_e_whatsapp():
    assert cnpj_valido(CNPJ_OK)
    assert not cnpj_valido("11222333000182")
    assert not cnpj_valido("11111111111111")
    assert problema_no_whatsapp("91988887777") is None
    assert problema_no_whatsapp("9132223333") is None  # fixo com WhatsApp Business
    assert problema_no_whatsapp("91888887777")  # 11 dígitos sem o 9
    assert problema_no_whatsapp("20988887777")  # DDD 20 não existe


def test_cria_conta_pj_e_entra_no_onboarding(client, receita):
    r = client.post("/cadastro", json=corpo())
    assert r.status_code == 201, r.text
    h = {"Authorization": f"Bearer {r.json()['token']}"}
    assert r.json()["clinica"] == "Clínica Sorriso"
    # conta nova vai direto para o onboarding guiado
    assert client.get("/onboarding", headers=h).json()["mostrar"] is True
    d = client.get("/clinica/dados", headers=h).json()
    assert d["documento"] == CNPJ_OK and d["documento_situacao"] == "verificado"
    assert d["razao_social"] == "SORRISO ODONTOLOGIA LTDA"
    assert d["cro_situacao"] == "pendente" and d["whatsapp"] == "91988887777" and d["cep"] == "66010000"
    assert client.get("/auth/eu", headers=h).json()["cro"] == "CRO-PA 1234"
    # e consegue entrar com e-mail e senha depois
    assert client.post("/auth/login", json={"email": "ana@sorriso.com", "senha": "SenhaForte123"}).status_code == 200


def test_cria_conta_pf_com_cpf(client):
    r = client.post("/cadastro", json=corpo(tipo_pessoa="fisica", documento="529.982.247-25"))
    assert r.status_code == 201, r.text
    h = {"Authorization": f"Bearer {r.json()['token']}"}
    d = client.get("/clinica/dados", headers=h).json()
    assert d["tipo_pessoa"] == "fisica" and d["documento_situacao"] == "digitos_ok" and d["razao_social"] is None


@pytest.mark.parametrize("mudar, trecho", [
    ({"tipo_pessoa": "fisica", "documento": "52998224724"}, "CPF inválido"),
    ({"documento": "11222333000182"}, "CNPJ inválido"),
    ({"cro_uf": "XX"}, "UF"),
    ({"cro_numero": "abc"}, "CRO"),
    ({"cro_numero": "12345678"}, "CRO"),
    ({"whatsapp": "123"}, "WhatsApp"),
    ({"cep": "6601"}, "CEP"),
    ({"senha": "curta1"}, "10 caracteres"),
    ({"aceite": False}, "termos"),
    ({"email": "nao-e-email"}, "email"),
])
def test_recusa_dado_invalido(client, receita, mudar, trecho):
    r = client.post("/cadastro", json=corpo(**mudar))
    assert r.status_code == 422, r.text
    assert trecho.lower() in r.text.lower()
    assert "SenhaForte123" not in r.text  # erro não devolve a senha


def test_cnpj_inexistente_ou_baixado_e_recusado(client, receita):
    receita["v"] = None
    r = client.post("/cadastro", json=corpo())
    assert r.status_code == 422 and "não encontrado" in r.json()["detail"]
    receita["v"] = {**RECEITA_ATIVA, "ativo": False, "situacao": "Baixada"}
    r = client.post("/cadastro", json=corpo())
    assert r.status_code == 422 and "baixada" in r.json()["detail"]


def test_receita_fora_do_ar_nao_trava_o_cadastro(client, receita):
    receita["v"] = docs.ConsultaIndisponivel("fora")
    r = client.post("/cadastro", json=corpo())
    assert r.status_code == 201
    h = {"Authorization": f"Bearer {r.json()['token']}"}
    assert client.get("/clinica/dados", headers=h).json()["documento_situacao"] == "digitos_ok"


def test_email_ou_documento_repetido(client, receita):
    assert client.post("/cadastro", json=corpo()).status_code == 201
    r = client.post("/cadastro", json=corpo(documento="11444777000161"))
    assert r.status_code == 409 and "e-mail" in r.json()["detail"]
    r = client.post("/cadastro", json=corpo(email="outra@sorriso.com"))
    assert r.status_code == 409 and "CNPJ" in r.json()["detail"]


def test_limite_de_contas_por_ip(client):
    for i in range(5):
        cpf = ["52998224725", "11144477735", "12345678909", "98765432100", "39053344705"][i]
        assert client.post("/cadastro", json=corpo(tipo_pessoa="fisica", documento=cpf, email=f"x{i}@a.com")).status_code == 201
    r = client.post("/cadastro", json=corpo(tipo_pessoa="fisica", documento=CPF_OK, email="x9@a.com"))
    assert r.status_code == 429


def test_consulta_cnpj_preenche_a_tela(client, receita):
    r = client.get(f"/cadastro/cnpj/{CNPJ_OK}")
    assert r.status_code == 200 and r.json()["razao_social"] == "SORRISO ODONTOLOGIA LTDA"
    assert client.get("/cadastro/cnpj/11222333000182").status_code == 422
    receita["v"] = docs.ConsultaIndisponivel("fora")
    assert client.get(f"/cadastro/cnpj/{CNPJ_OK}").status_code == 503


def test_traducao_das_apis_publicas(monkeypatch):
    """BrasilAPI responde; se cair, usa o CNPJá aberto. 404 = não existe."""
    chamadas = []

    def get(url, **kw):
        chamadas.append(url)
        if "brasilapi" in url:
            if "cep" in url:
                return httpx.Response(200, json={"street": "Av. Presidente Vargas", "neighborhood": "Campina", "city": "Belém", "state": "PA"})
            if CNPJ_OK in url:
                return httpx.Response(200, json={"razao_social": "X LTDA", "situacao_cadastral": 2, "descricao_situacao_cadastral": "ATIVA",
                                                  "descricao_tipo_de_logradouro": "RUA", "logradouro": "DAS FLORES", "municipio": "BELEM", "uf": "PA", "cep": "66010000"})
            raise httpx.ConnectError("fora")
        return httpx.Response(200, json={"status": {"code": "CLOSED", "label": "Baixada"}, "company": {"legalName": "Y LTDA"}, "address": {"state": "SP"}})

    monkeypatch.setattr(docs.httpx, "get", get)
    d = docs.consultar_cnpj(CNPJ_OK)
    assert d["ativo"] and d["razao_social"] == "X LTDA" and d["logradouro"] == "Rua Das Flores" and d["cidade"] == "Belem"
    d = docs.consultar_cnpj("11444777000161")  # BrasilAPI fora: CNPJá
    assert not d["ativo"] and d["situacao"] == "Baixada" and any("cnpja" in u for u in chamadas)
    assert docs.consultar_cep("66010000")["logradouro"] == "Av. Presidente Vargas"


def test_logo_privada_e_isolada(client, receita):
    a = {"Authorization": f"Bearer {client.post('/cadastro', json=corpo()).json()['token']}"}
    b = {"Authorization": "Bearer " + client.post("/cadastro", json=corpo(tipo_pessoa="fisica", documento=CPF_OK, email="b@b.com", clinica="Clínica B")).json()["token"]}
    assert client.get("/clinica/logo", headers=a).status_code == 404
    r = client.post("/clinica/logo", files={"arquivo": ("logo.png", PNG, "image/png")}, headers=a)
    assert r.status_code == 204, r.text
    assert client.get("/clinica/logo", headers=a).content == PNG
    assert client.get("/clinica/dados", headers=a).json()["tem_logo"] is True
    # B não vê a logo nem os dados de A
    assert client.get("/clinica/logo", headers=b).status_code == 404
    assert "Sorriso" not in client.get("/clinica/dados", headers=b).text
    # sem login, nada
    assert client.get("/clinica/logo").status_code == 401
    # PDF ou arquivo grande não vira logo
    assert client.post("/clinica/logo", files={"arquivo": ("x.pdf", b"%PDF-1.4 x", "application/pdf")}, headers=a).status_code == 415
    grande = PNG + b"\x00" * (2 * 1024 * 1024)
    assert client.post("/clinica/logo", files={"arquivo": ("g.png", grande, "image/png")}, headers=a).status_code == 413


def test_cli_cro(client, receita):
    client.post("/cadastro", json=corpo())
    assert [l["email"] for l in cro_pendentes()] == ["ana@sorriso.com"]
    marcar_cro("ana@sorriso.com", "verificado")
    assert cro_pendentes() == []
