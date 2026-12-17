"""Gestão do consultório: despesas, materiais, custo de material por procedimento e valor previsto de cada consulta.

Só tabelas novas (criadas pelo create_all), para não alterar as que já estão em produção.
Dinheiro sempre em centavos (inteiros). Quantidade de material pode ser fracionada (ex.: 0,5 tubete).
"""
from datetime import date, datetime

from sqlalchemy import Boolean, Date, DateTime, Float, ForeignKey, Index, Integer, String
from sqlalchemy.orm import Mapped, mapped_column

from .db import Base
from .models import agora

CATEGORIAS_DESPESA = ("aluguel", "pessoal", "material", "laboratorio", "contas", "impostos", "equipamento", "marketing", "outros")


class Despesa(Base):
    """Saída de dinheiro. Recorrente = se repete todo mês a partir de `data` (aluguel, salário, internet)
    até `encerrada_em`; avulsa = só no dia `data`."""

    __tablename__ = "despesa"
    id: Mapped[int] = mapped_column(primary_key=True)
    clinica_id: Mapped[int] = mapped_column(ForeignKey("clinica.id"), index=True)
    descricao: Mapped[str] = mapped_column(String(160))
    categoria: Mapped[str] = mapped_column(String(20), default="outros")
    valor: Mapped[int] = mapped_column(Integer)
    data: Mapped[date] = mapped_column(Date, index=True)
    recorrente: Mapped[bool] = mapped_column(Boolean, default=False)
    encerrada_em: Mapped[date | None] = mapped_column(Date)
    criado_em: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=agora)


class Material(Base):
    """Insumo do consultório (resina, anestésico, luva). Custo por unidade de uso; estoque na mesma unidade."""

    __tablename__ = "material"
    id: Mapped[int] = mapped_column(primary_key=True)
    clinica_id: Mapped[int] = mapped_column(ForeignKey("clinica.id"), index=True)
    nome: Mapped[str] = mapped_column(String(120))
    unidade: Mapped[str] = mapped_column(String(20), default="un")
    custo: Mapped[int] = mapped_column(Integer, default=0)  # centavos por unidade
    estoque: Mapped[float] = mapped_column(Float, default=0)
    estoque_minimo: Mapped[float] = mapped_column(Float, default=0)
    ativo: Mapped[bool] = mapped_column(Boolean, default=True)


class MaterialProcedimento(Base):
    """Ficha técnica: quanto de cada material um procedimento gasta."""

    __tablename__ = "material_procedimento"
    id: Mapped[int] = mapped_column(primary_key=True)
    clinica_id: Mapped[int] = mapped_column(ForeignKey("clinica.id"), index=True)
    procedimento_id: Mapped[int] = mapped_column(ForeignKey("procedimento.id"), index=True)
    material_id: Mapped[int] = mapped_column(ForeignKey("material.id"), index=True)
    quantidade: Mapped[float] = mapped_column(Float)

    __table_args__ = (Index("ix_material_procedimento_par", "procedimento_id", "material_id", unique=True),)


class ConsultaValor(Base):
    """Quanto a consulta vai render e se já foi paga. Sem esta linha, o valor sai da tabela de preços
    pelo nome do procedimento da consulta. Valor 0 = já está pago dentro de um orçamento."""

    __tablename__ = "consulta_valor"
    consulta_id: Mapped[int] = mapped_column(ForeignKey("consulta.id"), primary_key=True)
    clinica_id: Mapped[int] = mapped_column(ForeignKey("clinica.id"), index=True)
    procedimento_id: Mapped[int | None] = mapped_column(ForeignKey("procedimento.id"))
    valor: Mapped[int] = mapped_column(Integer, default=0)
    pago_em: Mapped[date | None] = mapped_column(Date, index=True)
    forma: Mapped[str | None] = mapped_column(String(20))
    atualizado_em: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=agora, onupdate=agora)
