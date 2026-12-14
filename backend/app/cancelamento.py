"""Cancelamento agendado e pedidos de reembolso da assinatura (tabelas novas, sem migração).

- CancelamentoAgendado: a assinatura foi cancelada para o fim do período já pago. O consultório usa
  até essa data e não é cobrado de novo. Desfazer = apagar a linha (e avisar a Stripe).
- PedidoReembolso: o pedido fica registrado com protocolo e data (prova do prazo). O reembolso em si
  é feito à mão pelo DentFlow no painel da Stripe; ver `python -m app.cli reembolsos`.
"""
from datetime import datetime

from sqlalchemy import DateTime, ForeignKey, Integer, String, Text
from sqlalchemy.orm import Mapped, mapped_column

from .db import Base
from .models import agora


class CancelamentoAgendado(Base):
    __tablename__ = "cancelamento_agendado"
    clinica_id: Mapped[int] = mapped_column(ForeignKey("clinica.id"), primary_key=True)
    cancela_em: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    pedido_por: Mapped[int | None] = mapped_column(ForeignKey("usuario.id"))
    pedido_em: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=agora)


class PedidoReembolso(Base):
    __tablename__ = "pedido_reembolso"
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    clinica_id: Mapped[int] = mapped_column(ForeignKey("clinica.id"), index=True)
    usuario_id: Mapped[int] = mapped_column(ForeignKey("usuario.id"))
    motivo: Mapped[str] = mapped_column(Text)
    situacao: Mapped[str] = mapped_column(String(12), default="aberto")  # aberto | aprovado | negado
    criado_em: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=agora)
    respondido_em: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
