"""Cria o consultório e o dentista (primeiro acesso).

Uso: python -m app.cli criar-dentista --clinica "Consultório X" --nome "Dra. Ana" --email ana@ex.com [--cro "CRO-PA 1234"]
A senha é pedida no terminal (não fica no histórico).

Plano manual (sem Stripe; ex.: cortesia, ou voltar alguém para Fundador):
     python -m app.cli plano --email ana@ex.com --plano essencial|profissional|clinica|fundador

CRO das contas criadas pela tela "Criar conta" (os CROs não têm API pública: conferir no site do CRO da UF):
     python -m app.cli cro                                   # lista quem está pendente
     python -m app.cli cro --email ana@ex.com --situacao verificado|recusado

Funil do onboarding por objetivo (conclusão, teste, configuração, 1ª vitória, pagantes):
     python -m app.cli funil
"""
import argparse
import getpass
import sys

from sqlalchemy import select

from .db import Base, SessionLocal, engine
from .models import Clinica, Usuario
from .security import hash_senha, problema_na_senha


def criar_dentista(clinica: str, nome: str, email: str, senha: str, cro: str | None = None) -> Usuario:
    Base.metadata.create_all(engine)
    erro = problema_na_senha(senha)
    if erro:
        raise ValueError(erro)
    with SessionLocal() as db:
        if db.scalar(select(Usuario).where(Usuario.email == email.lower())):
            raise ValueError("Já existe um usuário com esse e-mail.")
        c = db.scalar(select(Clinica).where(Clinica.nome == clinica)) or Clinica(nome=clinica)
        db.add(c)
        db.flush()
        u = Usuario(clinica_id=c.id, nome=nome, email=email.lower(), senha_hash=hash_senha(senha), cro=cro)
        db.add(u)
        db.commit()
        return u


def definir_plano(email: str, plano: str) -> str:
    from .planos import ATIVA, PLANOS, Assinatura, assinatura_da_clinica

    if plano not in PLANOS:
        raise ValueError(f"Plano deve ser um de: {', '.join(PLANOS)}")
    Base.metadata.create_all(engine)
    with SessionLocal() as db:
        u = db.scalar(select(Usuario).where(Usuario.email == email.lower()))
        if not u:
            raise ValueError("Não há usuário com esse e-mail.")
        a = assinatura_da_clinica(db, u.clinica_id) or Assinatura(clinica_id=u.clinica_id)
        a.plano, a.situacao = plano, ATIVA
        db.add(a)
        db.commit()
        return PLANOS[plano].nome


def funil() -> list[dict]:
    """Uma linha por objetivo escolhido no onboarding, com quantos consultórios chegaram a cada etapa.

    Pagante = assinatura de plano vendido (Essencial, Profissional ou Clínica) ativa ou atrasada.
    """
    from .models import PerfilClinica
    from .planos import ATIVA, ATRASADA, Assinatura

    Base.metadata.create_all(engine)
    with SessionLocal() as db:
        pagantes = set(db.scalars(select(Assinatura.clinica_id).where(
            Assinatura.plano.in_(["essencial", "profissional", "clinica"]), Assinatura.situacao.in_([ATIVA, ATRASADA]),
        )))
        linhas: dict[str, dict] = {}
        for p in db.scalars(select(PerfilClinica)):
            obj = p.objetivo or "(sem objetivo)"
            l = linhas.setdefault(obj, {"objetivo": obj, "comecaram": 0, "viram_plano": 0, "teste": 0,
                                         "configuraram": 0, "vitoria": 0, "pagantes": 0})
            l["comecaram"] += 1
            l["viram_plano"] += p.plano_visto_em is not None
            l["teste"] += p.teste_iniciado_em is not None
            l["configuraram"] += p.config_concluida_em is not None
            l["vitoria"] += p.primeira_vitoria_em is not None
            l["pagantes"] += p.clinica_id in pagantes
    return sorted(linhas.values(), key=lambda l: l["objetivo"])


def cro_pendentes() -> list[dict]:
    from .dados_clinica import DadosClinica

    Base.metadata.create_all(engine)
    with SessionLocal() as db:
        linhas = db.execute(
            select(DadosClinica, Usuario, Clinica).join(Clinica, Clinica.id == DadosClinica.clinica_id)
            .join(Usuario, Usuario.clinica_id == DadosClinica.clinica_id).where(DadosClinica.cro_situacao == "pendente")
            .order_by(DadosClinica.criado_em)
        ).all()
        return [{"email": u.email, "dentista": u.nome, "clinica": c.nome, "cro": f"CRO-{d.cro_uf} {d.cro_numero}",
                 "documento": f"{'CPF' if d.tipo_pessoa == 'fisica' else 'CNPJ'} {d.documento} ({d.documento_situacao})"}
                for d, u, c in linhas]


def marcar_cro(email: str, situacao: str) -> None:
    from .dados_clinica import DadosClinica

    if situacao not in ("verificado", "recusado", "pendente"):
        raise ValueError("Situação deve ser verificado, recusado ou pendente.")
    Base.metadata.create_all(engine)
    with SessionLocal() as db:
        u = db.scalar(select(Usuario).where(Usuario.email == email.lower()))
        d = db.get(DadosClinica, u.clinica_id) if u else None
        if not d:
            raise ValueError("Não há conta criada pela tela de cadastro com esse e-mail.")
        d.cro_situacao = situacao
        db.commit()


def main() -> None:
    p = argparse.ArgumentParser()
    sub = p.add_subparsers(dest="cmd", required=True)
    c = sub.add_parser("criar-dentista")
    c.add_argument("--clinica", required=True)
    c.add_argument("--nome", required=True)
    c.add_argument("--email", required=True)
    c.add_argument("--cro")
    pl = sub.add_parser("plano")
    pl.add_argument("--email", required=True)
    pl.add_argument("--plano", required=True)
    sub.add_parser("funil")
    cr = sub.add_parser("cro")
    cr.add_argument("--email")
    cr.add_argument("--situacao")
    a = p.parse_args()
    if a.cmd == "cro":
        try:
            if a.email and a.situacao:
                marcar_cro(a.email, a.situacao)
                print(f"Pronto: CRO de {a.email} marcado como {a.situacao}.")
            else:
                for l in cro_pendentes():
                    print(f"{l['cro']:<16} {l['dentista']} <{l['email']}> - {l['clinica']} - {l['documento']}")
        except ValueError as e:
            sys.exit(str(e))
        return
    if a.cmd == "funil":
        cols = ("objetivo", "comecaram", "viram_plano", "teste", "configuraram", "vitoria", "pagantes")
        print("  ".join(f"{c:>14}" for c in cols))
        for l in funil():
            print("  ".join(f"{l[c]:>14}" for c in cols))
        return
    if a.cmd == "plano":
        try:
            print(f"Pronto: consultório de {a.email} no plano {definir_plano(a.email, a.plano)}.")
        except ValueError as e:
            sys.exit(str(e))
        return
    senha = getpass.getpass("Senha (10+ caracteres, letras e números): ")
    if senha != getpass.getpass("Repita a senha: "):
        sys.exit("As senhas não conferem.")
    try:
        u = criar_dentista(a.clinica, a.nome, a.email, senha, a.cro)
    except ValueError as e:
        sys.exit(str(e))
    print(f"Pronto: {u.nome} ({u.email}) pode entrar no sistema.")


if __name__ == "__main__":
    main()
