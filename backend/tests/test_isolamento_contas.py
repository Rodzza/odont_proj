"""Cada conta só enxerga e altera o próprio consultório.

Varre TODAS as rotas do app: sem token / token inválido -> 401; com o token de
outro consultório, usando os ids do consultório A -> nunca 2xx, e os dados de A
continuam iguais depois do ataque.
"""
import base64
import re
from datetime import date

from fastapi.routing import APIRoute

from app.main import app
from app.security import criar_token

from conftest import entrar

# O webhook da Stripe não usa login: só aceita chamada assinada pela Stripe (test_planos.py).
PUBLICAS = {("POST", "/auth/login"), ("GET", "/saude"), ("GET", "/health"), ("GET", "/"), ("POST", "/stripe/webhook"),
            # Criar conta: pública de propósito, com limite por IP (test_cadastro.py).
            ("POST", "/cadastro"), ("GET", "/cadastro/cnpj/{cnpj}"), ("GET", "/cadastro/cep/{cep}"),
            # Segunda etapa do login (2FA): exige o desafio assinado que só a senha certa gera (test_dois_fatores.py).
            ("POST", "/auth/2fa/entrar")}
PNG = b"\x89PNG\r\n\x1a\n" + b"\x00" * 64
# Assinatura desenhada: PNG 1x1 válido não serve (lado mínimo 20 px); cabeçalho IHDR 300x120.
ASSINATURA_PNG = b"\x89PNG\r\n\x1a\n" + b"\x00\x00\x00\rIHDR" + (300).to_bytes(4, "big") + (120).to_bytes(4, "big") + b"\x08\x06\x00\x00\x00" + b"\x00" * 40
ASSINATURA = {"imagem": "data:image/png;base64," + base64.b64encode(ASSINATURA_PNG).decode(), "nome_assinante": "Paciente Secreto A", "confirmo": True}


def _rotas():
    # FastAPI 0.165 não achata mais os include_router em app.routes: cada um vira um wrapper com
    # original_router. Descemos recursivamente para varrer TODAS as rotas, não só /health.
    def _apiroutes(rotas):
        for r in rotas:
            if isinstance(r, APIRoute):
                yield r
            sub = getattr(r, "original_router", None) or getattr(r, "router", None)
            if sub is not None and getattr(sub, "routes", None):
                yield from _apiroutes(sub.routes)

    for r in _apiroutes(app.routes):
        for m in (r.methods or set()) - {"HEAD", "OPTIONS"}:
            yield m, r.path


def _popular_a(client, a):
    pid = client.post("/pacientes", json={"nome": "Paciente Secreto A", "telefone": "91988887777"}, headers=a).json()["id"]
    cid = client.post("/consultas", json={"paciente_id": pid, "inicio": "2026-12-10T09:00", "duracao_min": 30}, headers=a).json()["id"]
    proc = client.post("/procedimentos", json={"nome": "Proc A", "valor": 1000}, headers=a).json()["id"]
    orc = client.post(f"/pacientes/{pid}/orcamentos", json={"itens": [{"descricao": "Restauração", "valor": 10000}, {"descricao": "Limpeza", "valor": 5000}]}, headers=a).json()
    orc2 = client.post(f"/pacientes/{pid}/orcamentos", json={"itens": [{"descricao": "Clareamento", "valor": 9000}]}, headers=a).json()["id"]
    apr = client.post(f"/orcamentos/{orc['id']}/aprovar", json={"parcelas": 2, "primeiro_vencimento": date.today().isoformat()}, headers=a).json()
    trat = client.post(f"/pacientes/{pid}/tratamentos", json={"descricao": "Ajuste A"}, headers=a).json()["id"]
    client.put(f"/pacientes/{pid}/anamnese", json={
        "queixa_principal": "Queixa Secreta A", "rg": "0000000", "profissao": "Profissão Secreta A",
        "saude": {"hepatite": "sim"}, "oclusao": {"dor_cabeca": "sim"}, "condicoes_pre": "Condição Secreta A",
    }, headers=a)
    evo = client.post(f"/pacientes/{pid}/evolucoes", json={"texto": "Anotação secreta A"}, headers=a).json()["id"]
    client.put(f"/pacientes/{pid}/odontograma/16", json={"situacao": "coroa", "faces": {}}, headers=a)
    exame = client.post(f"/pacientes/{pid}/periodontogramas", json={}, headers=a).json()["id"]
    client.post("/ajuda/tour", headers=a)
    # Perfil do onboarding com texto livre (nome da equipe) para conferir que B não enxerga
    client.put("/onboarding", json={"respostas": {"papel": "dono", "objetivo": "faltas"}, "etapa": "equipe",
                                    "equipe": [{"nome": "Equipe Secreto A", "funcao": "secretaria"}]}, headers=a)
    # Pedido de reembolso com texto livre: B não pode ver na lista dele
    client.post("/plano/reembolso", json={"motivo": "Reembolso Secreto A"}, headers=a)
    anexo = client.post(f"/pacientes/{pid}/anexos", files={"arquivo": ("raiox.png", PNG, "image/png")}, headers=a).json()["id"]
    # Assinatura do paciente na evolução e TCLE (modelo personalizado + termo assinado)
    evo2 = client.post(f"/pacientes/{pid}/evolucoes", json={"texto": "Procedimento secreta A assinado"}, headers=a).json()["id"]
    client.put("/termos/modelo", json={"titulo": "Termo Secreto A", "texto": "Texto do modelo Secreto A para {{paciente}}."}, headers=a)
    termo = client.post(f"/pacientes/{pid}/termos", json={"titulo": "TCLE Secreto A", "texto": "Consentimento Secreto A do paciente.", "orcamento_id": orc["id"]}, headers=a).json()["id"]
    assinatura = client.post(f"/termos/{termo}/assinatura", json=ASSINATURA, headers=a).json()["id"]
    client.post(f"/evolucoes/{evo2}/assinatura", json=ASSINATURA, headers=a)
    # Painel financeiro (PR 11): despesa, material com ficha técnica e valor de consulta
    desp = client.post("/despesas", json={"descricao": "Despesa Secreta A", "categoria": "outros", "valor": 1000, "data": date.today().isoformat()}, headers=a).json()["id"]
    mat = client.post("/materiais", json={"nome": "Material Secreto A", "custo": 500}, headers=a).json()["id"]
    client.put(f"/procedimentos/{proc}/materiais", json=[{"material_id": mat, "quantidade": 1}], headers=a)
    client.put(f"/consultas/{cid}/valor", json={"procedimento_id": proc, "valor": 12345}, headers=a)
    # Ortodontia (módulo em stand-by): ligado para A e para B, para B chegar até a checagem de dono
    from app.cli import ligar_modulo

    ligar_modulo("Consultório Sorriso", "orto")
    orto = client.post(f"/pacientes/{pid}/orto", json={"aparelho": "autoligado", "queixa": "Queixa Secreta A"}, headers=a).json()["id"]
    client.post(f"/orto/{orto}/manutencoes", json={"observacao": "Manutenção secreta A"}, headers=a)
    ids = {
        "despesa_id": desp, "material_id": mat,
        "tratamento_id": orto,
        "paciente_id": pid, "evolucao_id": evo, "termo_id": termo, "assinatura_id": assinatura, "consulta_id": cid, "proc_id": proc, "orc_id": orc2, "item_id": trat,
        "parcela_id": apr["parcelas"][0]["id"], "exame_id": exame, "anexo_id": anexo, "numero": 16, "evo": evo,
    }
    return ids


CORPOS = {
    "/pacientes": {"nome": "Invasor", "telefone": "91988887777"},
    "/pacientes/{paciente_id}": {"nome": "Invasor"},
    "/consultas": {"inicio": "2026-12-11T09:00", "duracao_min": 30},
    "/consultas/{consulta_id}": {"inicio": "2026-12-11T09:00", "duracao_min": 30},
    "/consultas/{consulta_id}/status": {"status": "cancelada"},
    "/procedimentos/{proc_id}": {"nome": "Invasor", "valor": 1},
    "/pacientes/{paciente_id}/orcamentos": {"itens": [{"descricao": "Invasor", "valor": 1}]},
    "/orcamentos/{orc_id}": {"itens": [{"descricao": "Invasor", "valor": 1}]},
    "/orcamentos/{orc_id}/aprovar": {"parcelas": 1, "primeiro_vencimento": date.today().isoformat()},
    "/pacientes/{paciente_id}/tratamentos": {"descricao": "Invasor"},
    "/parcelas/{parcela_id}/pagar": {"forma": "pix", "pago_em": date.today().isoformat()},
    "/parcelas/{parcela_id}/estornar": {"motivo": "Invasor tentando estornar"},
    "/pacientes/{paciente_id}/anamnese": {"queixa_principal": "invasor", "saude": {"hepatite": "nao"}},
    "/pacientes/{paciente_id}/evolucoes": {"texto": "Invasor escreveu"},
    "/pacientes/{paciente_id}/odontograma/{numero}": {"situacao": "ausente", "faces": {}},
    "/pacientes/{paciente_id}/periodontogramas": {},
    "/periodontogramas/{exame_id}": {"data": date.today().isoformat()},
    "/pacientes/{paciente_id}/termos": {"titulo": "Invasor", "texto": "Texto do invasor com mais de vinte letras"},
    "/evolucoes/{evolucao_id}/assinatura": ASSINATURA,
    "/termos/{termo_id}/assinatura": ASSINATURA,
    "/despesas/{despesa_id}": {"descricao": "Invasor", "categoria": "outros", "valor": 1, "data": date.today().isoformat()},
    "/materiais/{material_id}": {"nome": "Invasor", "custo": 1},
    "/materiais/{material_id}/compra": {"quantidade": 1, "data": date.today().isoformat()},
    "/consultas/{consulta_id}/valor": {"valor": 1},
    "/consultas/{consulta_id}/valor/limpar": {},
    "/consultas/{consulta_id}/receber": {"forma": "pix", "pago_em": date.today().isoformat()},
    "/pacientes/{paciente_id}/orto": {"aparelho": "autoligado"},
    "/orto/{tratamento_id}": {"aparelho": "autoligado"},
    "/orto/{tratamento_id}/manutencoes": {"observacao": "Invasor"},
}


def _foto(client, a, ids):
    """Tudo que A enxerga, para comparar antes e depois do ataque."""
    pid = ids["paciente_id"]
    urls = [
        "/pacientes?todos=true", f"/pacientes/{pid}", "/consultas?de=2026-12-01&ate=2026-12-31", "/procedimentos",
        f"/pacientes/{pid}/orcamentos", f"/pacientes/{pid}/tratamentos", f"/pacientes/{pid}/anamnese",
        f"/pacientes/{pid}/evolucoes", f"/pacientes/{pid}/odontograma", f"/pacientes/{pid}/periodontogramas",
        f"/pacientes/{pid}/anexos", "/onboarding", f"/pacientes/{pid}/termos", "/termos/modelo",
        f"/termos/{ids['termo_id']}", f"/assinaturas/{ids['assinatura_id']}/imagem",
        "/despesas", "/materiais", f"/procedimentos/{ids['proc_id']}/materiais", f"/consultas/{ids['consulta_id']}/valor", "/painel",
        f"/pacientes/{pid}/orto",
    ]
    foto = {}
    for u in urls:
        r = client.get(u, headers=a)
        foto[u] = (r.status_code, re.sub(r'"(criado_em|atualizado_em|em)":"[^"]*"', "", r.text))
    return foto


def test_rotas_exigem_login(client):
    a = entrar(client)
    ids = _popular_a(client, a)
    sem, lixo = {}, {"Authorization": "Bearer abc.def.ghi"}
    for m, p in _rotas():
        if (m, p) in PUBLICAS:
            continue
        url = p.format(**{k: ids.get(k, 1) for k in re.findall(r"{(\w+)}", p)})
        for h in (sem, lixo):
            r = client.request(m, url, headers=h, json=CORPOS.get(p, {}))
            assert r.status_code == 401, (m, p, r.status_code, r.text)


def test_token_de_usuario_de_outro_consultorio_forjado_falha(client):
    a = entrar(client)
    ids = _popular_a(client, a)
    entrar(client, "bia@outro.com", "Clínica B")
    # token assinado certo, mas dizendo "sou o usuário 2 da clínica 1" -> recusado
    falso = {"Authorization": f"Bearer {criar_token(2, 1)}"}
    assert client.get(f"/pacientes/{ids['paciente_id']}", headers=falso).status_code == 401


def test_outro_consultorio_nao_le_nem_altera_nada(client):
    a = entrar(client)
    ids = _popular_a(client, a)
    b = entrar(client, "bia@outro.com", "Clínica B")
    from app.cli import ligar_modulo

    ligar_modulo("Clínica B", "orto")
    antes = _foto(client, a, ids)

    testadas = 0
    for m, p in _rotas():
        if (m, p) in PUBLICAS or "{" not in p:
            continue
        faltando = [k for k in re.findall(r"{(\w+)}", p) if k not in ids]
        assert not faltando, f"Rota nova {m} {p}: crie o dado de A em _popular_a e ponha {faltando} em ids"
        url = p.format(**{k: ids[k] for k in re.findall(r"{(\w+)}", p)})
        corpo = dict(CORPOS.get(p, {}))
        if p.startswith("/consultas"):
            corpo["paciente_id"] = ids["paciente_id"]
        if p.endswith("/anexos") and m == "POST":
            r = client.post(url, files={"arquivo": ("x.png", PNG, "image/png")}, headers=b)
        else:
            r = client.request(m, url, headers=b, json=corpo)
        assert r.status_code in (403, 404, 422), (m, p, r.status_code, r.text)
        assert "Secreto A" not in r.text and "secreta A" not in r.text, (m, p)
        testadas += 1
    assert testadas >= 35

    # Rotas sem id (listas, resumo) de B não mostram nada de A
    for m, p in _rotas():
        if m == "GET" and "{" not in p and (m, p) not in PUBLICAS:
            r = client.get(p + ("?de=2026-12-01&ate=2026-12-31" if p == "/consultas" else ""), headers=b)
            assert "Secreto A" not in r.text and "Secreta A" not in r.text and "Proc A" not in r.text, (p, r.text)

    # B tenta criar coisa sua apontando para o paciente de A
    r = client.post("/consultas", json={"paciente_id": ids["paciente_id"], "inicio": "2026-12-12T09:00", "duracao_min": 30}, headers=b)
    assert r.status_code in (404, 422)
    pb = client.post("/pacientes", json={"nome": "Paciente B"}, headers=b).json()["id"]
    cb = client.post("/consultas", json={"paciente_id": pb, "inicio": "2026-12-12T09:00", "duracao_min": 30}, headers=b).json()["id"]
    r = client.put(f"/consultas/{cb}", json={"paciente_id": ids["paciente_id"], "inicio": "2026-12-12T09:00", "duracao_min": 30}, headers=b)
    assert r.status_code in (404, 422)
    r = client.post(f"/pacientes/{pb}/evolucoes", json={"texto": "retifica de A", "retifica_id": ids["evo"]}, headers=b)
    assert r.status_code == 422

    assert _foto(client, a, ids) == antes
