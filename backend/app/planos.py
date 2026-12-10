"""Planos de assinatura e o que cada um libera.

A assinatura de cada consultório fica na tabela `assinatura`. Consultório SEM linha
nessa tabela é "Fundador": tudo liberado, sem cobrança. Assim as contas que já
existem (demo, testes e a dentista piloto) não perdem nada quando isto sobe.

Quem muda a assinatura é o webhook da Stripe (routers/assinatura.py) ou o
comando `python -m app.cli plano`.

Para proteger uma rota por plano:  Depends(exige_recurso("painel_financeiro")).
"""
from dataclasses import dataclass, field
from datetime import datetime

from fastapi import Depends, HTTPException, status
from sqlalchemy import DateTime, ForeignKey, Integer, String, select
from sqlalchemy.orm import Mapped, Session, mapped_column

from .db import Base, get_db
from .deps import usuario_atual
from .models import Usuario, agora

# ---------- O que cada plano libera ----------

BASICO = ("agenda", "prontuario", "odontograma", "periodontograma", "orcamentos", "financeiro")
PROFISSIONAL = ("painel_financeiro", "materiais", "lembrete_whatsapp", "precisa_atencao")
CLINICA = ("ortodontia", "implantodontia", "ia")
TODOS = BASICO + PROFISSIONAL + CLINICA


@dataclass(frozen=True)
class Plano:
    codigo: str
    nome: str
    preco: int  # centavos por mês
    dentistas: int | None  # None = sem limite
    secretarias: int | None
    recursos: tuple[str, ...]
    destaques: tuple[str, ...] = field(default=())
    vendido: bool = True
    # Para quem é o plano, em uma frase. Os planos sobem por dois eixos que o dentista
    # reconhece sozinho: quantos dentistas atendem e quanto de gestão o consultório quer.
    para_quem: str = ""


PLANOS: dict[str, Plano] = {
    "essencial": Plano(
        "essencial", "Essencial", 12900, 1, 1, BASICO,
        ("1 dentista + 1 secretária", "Agenda e confirmação pelo WhatsApp", "Prontuário, odontograma e periodontograma",
         "Orçamentos e contas a receber"),
        para_quem="Para quem atende sozinho e quer largar o papel e o caderno de agenda.",
    ),
    "profissional": Plano(
        "profissional", "Profissional", 21900, 2, None, BASICO + PROFISSIONAL,
        ("Até 2 dentistas", "Tudo do Essencial", "Painel financeiro do mês", "Controle de materiais",
         "Lembrete automático pelo WhatsApp", "Lista \"precisa de atenção\""),
        para_quem="Para quem quer saber quanto sobra no fim do mês e perder menos consultas.",
    ),
    "clinica": Plano(
        "clinica", "Clínica", 34900, None, None, TODOS,
        ("3 ou mais dentistas", "Tudo do Profissional", "Ortodontia e Implantodontia", "IA no prontuário"),
        para_quem="Para clínicas com equipe e especialidades, que precisam de tudo num lugar só.",
    ),
    # Contas de antes da cobrança e testadores: tudo liberado, sem preço.
    "fundador": Plano("fundador", "Fundador", 0, None, None, TODOS, ("Tudo liberado",), vendido=False),
}
VENDIDOS = tuple(p for p in PLANOS.values() if p.vendido)

# Situações da assinatura
ATIVA, PENDENTE, ATRASADA, SUSPENSA = "ativa", "pendente", "atrasada", "suspensa"


def situacao_da_stripe(status_stripe: str) -> str:
    """Traduz o status da assinatura na Stripe.

    Pagamento atrasado (past_due) continua usando: a Stripe ainda está tentando cobrar.
    Só suspende quando ela desiste (unpaid) ou a assinatura é cancelada.
    """
    return {
        "active": ATIVA,
        "trialing": ATIVA,
        "past_due": ATRASADA,
        "incomplete": PENDENTE,
        "paused": SUSPENSA,
        "unpaid": SUSPENSA,
        "canceled": SUSPENSA,
        "incomplete_expired": SUSPENSA,
    }.get(status_stripe, PENDENTE)


class Assinatura(Base):
    __tablename__ = "assinatura"
    id: Mapped[int] = mapped_column(primary_key=True)
    clinica_id: Mapped[int] = mapped_column(ForeignKey("clinica.id"), unique=True, index=True)
    plano: Mapped[str] = mapped_column(String(20), default="fundador")
    situacao: Mapped[str] = mapped_column(String(12), default=ATIVA)
    stripe_cliente: Mapped[str | None] = mapped_column(String(80), index=True)
    stripe_assinatura: Mapped[str | None] = mapped_column(String(80), index=True)
    fim_periodo: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    # Momento (Unix) do último evento da Stripe aplicado: evento velho que chega atrasado é ignorado.
    evento_em: Mapped[int] = mapped_column(Integer, default=0)
    atualizado_em: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=agora, onupdate=agora)


def assinatura_da_clinica(db: Session, clinica_id: int) -> Assinatura | None:
    return db.scalar(select(Assinatura).where(Assinatura.clinica_id == clinica_id))


def plano_efetivo(a: Assinatura | None) -> tuple[Plano, str]:
    """Plano e situação valendo agora. Sem assinatura = Fundador ativo.

    Enquanto a primeira compra não é confirmada (pendente), continua valendo o que
    havia antes, que para quem veio do Fundador é o Fundador.
    """
    if a is None:
        return PLANOS["fundador"], ATIVA
    return PLANOS.get(a.plano, PLANOS["fundador"]), a.situacao


def recursos_da_clinica(db: Session, clinica_id: int) -> set[str]:
    plano, sit = plano_efetivo(assinatura_da_clinica(db, clinica_id))
    if sit == SUSPENSA:
        return set(BASICO)  # só leitura (ver deps.usuario_atual); recursos pagos somem
    return set(plano.recursos)


def exige_recurso(recurso: str):
    """Dependência de rota: sem o recurso no plano, responde 403 com o plano que libera."""
    assert recurso in TODOS, recurso
    precisa = next(p.nome for p in VENDIDOS if recurso in p.recursos)

    def _checa(u: Usuario = Depends(usuario_atual), db: Session = Depends(get_db)) -> Usuario:
        if recurso not in recursos_da_clinica(db, u.clinica_id):
            raise HTTPException(status.HTTP_403_FORBIDDEN, f"Disponível a partir do plano {precisa}.")
        return u

    return _checa
