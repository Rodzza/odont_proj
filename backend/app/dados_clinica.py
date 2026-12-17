"""Tabela dos dados do cadastro self-service (fica fora de models.py para não colidir com outros PRs)."""
from datetime import datetime

from sqlalchemy import DateTime, ForeignKey, String
from sqlalchemy.orm import Mapped, mapped_column

from .db import Base
from .models import agora


class DadosClinica(Base):
    """Dados do cadastro self-service (tela "Criar conta"), um por consultório.

    Tabela nova (criada pelo create_all) para não mexer na `clinica`, que já existe em produção.
    Consultório sem linha aqui = conta criada pelo suporte (CLI), como demo e teste1..9.
    """

    __tablename__ = "dados_clinica"
    clinica_id: Mapped[int] = mapped_column(ForeignKey("clinica.id"), primary_key=True)
    tipo_pessoa: Mapped[str] = mapped_column(String(10))  # fisica | juridica
    documento: Mapped[str] = mapped_column(String(14), unique=True)  # CPF (11) ou CNPJ (14), só dígitos
    # verificado = conferido na Receita (CNPJ ativo); digitos_ok = só dígitos verificadores (CPF, ou
    # CNPJ quando a consulta estava fora do ar e precisa ser conferido de novo).
    documento_situacao: Mapped[str] = mapped_column(String(12))
    razao_social: Mapped[str | None] = mapped_column(String(160))
    cep: Mapped[str] = mapped_column(String(8))
    logradouro: Mapped[str] = mapped_column(String(160))
    numero: Mapped[str] = mapped_column(String(20))
    complemento: Mapped[str | None] = mapped_column(String(80))
    bairro: Mapped[str] = mapped_column(String(80))
    cidade: Mapped[str] = mapped_column(String(80))
    uf: Mapped[str] = mapped_column(String(2))
    email_contato: Mapped[str] = mapped_column(String(254))
    whatsapp: Mapped[str] = mapped_column(String(11))
    cro_uf: Mapped[str] = mapped_column(String(2))
    cro_numero: Mapped[str] = mapped_column(String(8))
    # pendente = formato e UF conferidos, falta conferir no site do CRO; verificado | recusado (suporte)
    cro_situacao: Mapped[str] = mapped_column(String(12), default="pendente")
    logo_chave: Mapped[str | None] = mapped_column(String(64))
    logo_tipo: Mapped[str | None] = mapped_column(String(20))
    criado_em: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=agora)
    atualizado_em: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=agora, onupdate=agora)
