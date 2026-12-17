"""Privacidade (LGPD): perfis de acesso, registro de aceite dos termos e RLS no Supabase.

Perfis (papel do usuário dentro do consultório):
- dentista   (padrão) acesso a tudo do consultório, inclusive prontuário e assinatura.
- secretaria agenda, cadastro de pacientes e financeiro (VÊ tudo e lembra o paciente; ALTERAR valores só
             se o dentista liberar em PermissaoSecretaria). NÃO vê prontuário clínico (anamnese,
             evolução, odontograma, periodontograma, anexos) nem mexe na assinatura.
Usuário sem linha em `papel_usuario` é dentista (as contas que já existem não mudam).

Aceites: guardamos QUEM aceitou QUAL versão de QUAL documento, QUANDO e de qual IP, para provar
o aceite dos Termos de Uso, da Política de Privacidade e das condições da assinatura.

RLS: o backend fala com o Postgres como dono das tabelas (usuário postgres), que não passa pelo
RLS. Ligar o RLS sem políticas bloqueia a API pública do Supabase (anon/authenticated) e não
muda nada para o backend. `proteger_tabelas` liga em toda tabela nova a cada subida.
"""
import logging
from datetime import datetime

from fastapi import Depends, HTTPException, Request, status
from sqlalchemy import Boolean, DateTime, ForeignKey, Integer, String, text
from sqlalchemy.engine import Engine
from sqlalchemy.orm import Mapped, Session, mapped_column

from .db import Base, get_db
from .deps import usuario_atual
from .models import Usuario, agora

log = logging.getLogger(__name__)

DENTISTA, SECRETARIA = "dentista", "secretaria"
PAPEIS = (DENTISTA, SECRETARIA)

# Versão dos documentos legais. Ao mudar o texto de um deles no app (frontend/src/lib/legal),
# suba a versão aqui e lá: o aceite guardado diz exatamente qual texto a pessoa aceitou.
VERSAO_TERMOS = "2026-12-14"
VERSAO_PRIVACIDADE = "2026-12-14"
VERSAO_ASSINATURA = "2026-12-14"  # condições de cobrança, renovação e cancelamento


class PapelUsuario(Base):
    """Perfil de acesso do usuário. Tabela nova (create_all) para não mexer em `usuario`."""

    __tablename__ = "papel_usuario"
    usuario_id: Mapped[int] = mapped_column(ForeignKey("usuario.id"), primary_key=True)
    clinica_id: Mapped[int] = mapped_column(ForeignKey("clinica.id"), index=True)
    papel: Mapped[str] = mapped_column(String(20), default=DENTISTA)
    atualizado_em: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=agora, onupdate=agora)


class AceiteTermos(Base):
    """Prova do aceite: nunca se apaga nem se edita (um aceite novo vira outra linha)."""

    __tablename__ = "aceite_termos"
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    clinica_id: Mapped[int] = mapped_column(ForeignKey("clinica.id"), index=True)
    usuario_id: Mapped[int] = mapped_column(ForeignKey("usuario.id"), index=True)
    documento: Mapped[str] = mapped_column(String(20))  # termos | privacidade | assinatura
    versao: Mapped[str] = mapped_column(String(20))
    ip: Mapped[str | None] = mapped_column(String(64))
    aceito_em: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=agora)


class PermissaoSecretaria(Base):
    """O que o dentista liberou para a secretária do consultório. Sem linha = nada extra liberado.

    altera_financeiro: a secretária SEMPRE vê o financeiro (contas a receber, quem está devendo);
    gravar valores (preços, orçamentos, receber/estornar parcela ou consulta, despesas, materiais)
    só com esta autorização do dentista.
    """

    __tablename__ = "permissao_secretaria"
    clinica_id: Mapped[int] = mapped_column(ForeignKey("clinica.id"), primary_key=True)
    altera_financeiro: Mapped[bool] = mapped_column(Boolean, default=False)
    atualizado_por: Mapped[int | None] = mapped_column(ForeignKey("usuario.id"))
    atualizado_em: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=agora, onupdate=agora)


def secretaria_altera_financeiro(db: Session, clinica_id: int) -> bool:
    p = db.get(PermissaoSecretaria, clinica_id)
    return bool(p and p.altera_financeiro)


def papel_de(db: Session, u: Usuario) -> str:
    p = db.get(PapelUsuario, u.id)
    return p.papel if p else DENTISTA


def registrar_aceite(db: Session, u: Usuario, documento: str, versao: str, request: Request | None) -> None:
    ip = request.client.host if request and request.client else None
    db.add(AceiteTermos(clinica_id=u.clinica_id, usuario_id=u.id, documento=documento, versao=versao, ip=ip))


def exige_dentista(u: Usuario = Depends(usuario_atual), db: Session = Depends(get_db)) -> Usuario:
    """Prontuário clínico e assinatura: só o perfil dentista. Conferido no SERVIDOR, não só na tela."""
    if papel_de(db, u) != DENTISTA:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Seu perfil não tem acesso a esta parte. Peça ao dentista responsável.")
    return u


def exige_edicao_financeira(u: Usuario = Depends(usuario_atual), db: Session = Depends(get_db)) -> Usuario:
    """Gravar valores no financeiro: dentista sempre; secretária só se o dentista autorizou."""
    if papel_de(db, u) == SECRETARIA and not secretaria_altera_financeiro(db, u.clinica_id):
        raise HTTPException(
            status.HTTP_403_FORBIDDEN,
            "Você pode ver o financeiro, mas alterar valores precisa de autorização do dentista.",
        )
    return u


def comandos_rls(tabelas: list[str]) -> list[str]:
    """SQL que liga o RLS (sem políticas = ninguém da API pública lê) e tira acesso de anon/authenticated."""
    sql = []
    for t in tabelas:
        sql.append(f'ALTER TABLE public."{t}" ENABLE ROW LEVEL SECURITY')
        sql.append(f'REVOKE ALL ON TABLE public."{t}" FROM anon, authenticated')
    return sql


def proteger_tabelas(engine: Engine) -> int:
    """Só no Postgres do Supabase (onde existem os papéis anon/authenticated). Nunca derruba a subida."""
    if engine.dialect.name != "postgresql":
        return 0
    feitos = 0
    try:
        with engine.begin() as con:
            tem_supabase = con.execute(text("SELECT count(*) FROM pg_roles WHERE rolname IN ('anon','authenticated')")).scalar() == 2
            if not tem_supabase:
                return 0
            sem_rls = [
                r[0] for r in con.execute(text(
                    "SELECT c.relname FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace "
                    "WHERE n.nspname = 'public' AND c.relkind = 'r' AND NOT c.relrowsecurity"
                ))
            ]
            nossas = {t.name for t in Base.metadata.sorted_tables}
            for cmd in comandos_rls([t for t in sem_rls if t in nossas]):
                con.execute(text(cmd))
                feitos += 1
    except Exception:  # noqa: BLE001 - segurança extra; o app continua protegido pelo filtro de clinica_id
        log.exception("Não foi possível ligar o RLS nas tabelas novas")
    return feitos
