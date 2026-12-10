"""Cria o consultório e o dentista (primeiro acesso).

Uso: python -m app.cli criar-dentista --clinica "Consultório X" --nome "Dra. Ana" --email ana@ex.com [--cro "CRO-PA 1234"]
A senha é pedida no terminal (não fica no histórico).

Plano manual (sem Stripe; ex.: cortesia, ou voltar alguém para Fundador):
     python -m app.cli plano --email ana@ex.com --plano essencial|profissional|clinica|fundador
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
    a = p.parse_args()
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
