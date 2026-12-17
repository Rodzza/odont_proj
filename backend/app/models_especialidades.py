"""Especialidades em stand-by: Ortodontia e Implantodontia.

Ficam no banco desde já, mas escondidas: só aparecem para a clínica que tiver o
módulo ligado em ClinicaModulo. Na sessão de testes ninguém tem, então ninguém vê.

Para ativar: importar este módulo em main.py (para o create_all criar as tabelas)
e proteger os routers com Depends(exige_modulo("orto")) / ("implante").

Mesmas regras do resto do sistema: clinica_id em tudo, dinheiro em centavos,
registro clínico não se apaga (arquiva), quem mexeu fica na auditoria.
"""
from datetime import date, datetime

from fastapi import Depends, HTTPException, status
from sqlalchemy import Boolean, Date, DateTime, ForeignKey, Index, Integer, String, Text, select
from sqlalchemy.orm import Mapped, Session, mapped_column, relationship

from .db import Base, get_db
from .deps import usuario_atual
from .models import Usuario, agora

# ---------- Feature flag por clínica ----------

MODULOS = ("perio", "orto", "implante")


class ClinicaModulo(Base):
    """Módulo de especialidade liberado para uma clínica (plano Pro ou adicional pago)."""

    __tablename__ = "clinica_modulo"
    id: Mapped[int] = mapped_column(primary_key=True)
    clinica_id: Mapped[int] = mapped_column(ForeignKey("clinica.id"), index=True)
    modulo: Mapped[str] = mapped_column(String(20))  # um de MODULOS
    ativo: Mapped[bool] = mapped_column(Boolean, default=True)
    liberado_em: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=agora)

    __table_args__ = (Index("ix_clinica_modulo", "clinica_id", "modulo", unique=True),)


# Módulo -> recurso do plano que o libera (backend/app/planos.py). Periodontia é de todo plano.
RECURSO_DO_MODULO = {"orto": "ortodontia", "implante": "implantodontia"}


def modulos_ligados(db: Session, clinica_id: int) -> set[str]:
    """Módulos ligados para a clínica (stand-by: só quem o suporte ligou pela CLI)."""
    ativos = db.scalars(
        select(ClinicaModulo.modulo).where(ClinicaModulo.clinica_id == clinica_id, ClinicaModulo.ativo.is_(True))
    )
    return {"perio", *ativos}


def modulos_da_clinica(db: Session, clinica_id: int) -> set[str]:
    """O que a clínica pode usar agora: módulo ligado E plano que libera (Clínica ou Fundador).
    Usado pelo frontend (GET /modulos) para decidir quais abas mostrar. Periodontia vem sempre."""
    from .planos import recursos_da_clinica

    recursos = recursos_da_clinica(db, clinica_id)
    return {m for m in modulos_ligados(db, clinica_id) if m not in RECURSO_DO_MODULO or RECURSO_DO_MODULO[m] in recursos}


def exige_modulo(modulo: str):
    """Dependência FastAPI. Módulo desligado: 404 (a rota "não existe" para a clínica).
    Módulo ligado mas o plano não inclui: 403 com o plano que libera (mesma regra do exige_recurso)."""
    from .planos import exige_recurso

    checa_plano = exige_recurso(RECURSO_DO_MODULO[modulo]) if modulo in RECURSO_DO_MODULO else None

    def _checa(u: Usuario = Depends(usuario_atual), db: Session = Depends(get_db)) -> Usuario:
        if modulo not in modulos_ligados(db, u.clinica_id):
            raise HTTPException(status.HTTP_404_NOT_FOUND, "Não encontrado.")
        if checa_plano:
            checa_plano(u, db)
        return u

    return _checa


# ---------- Ortodontia ----------


class TratamentoOrto(Base):
    """Um tratamento ortodôntico do paciente (normalmente um ativo por vez; pode haver retratamento)."""

    __tablename__ = "orto_tratamento"
    id: Mapped[int] = mapped_column(primary_key=True)
    clinica_id: Mapped[int] = mapped_column(ForeignKey("clinica.id"), index=True)
    paciente_id: Mapped[int] = mapped_column(ForeignKey("paciente.id"), index=True)
    dentista_id: Mapped[int] = mapped_column(ForeignKey("usuario.id"))
    # Diagnóstico
    classe_angle: Mapped[str | None] = mapped_column(String(10))  # I, II-1, II-2, III
    queixa: Mapped[str | None] = mapped_column(Text)
    diagnostico: Mapped[str | None] = mapped_column(Text)  # mordida aberta/cruzada, apinhamento, overjet...
    plano: Mapped[str | None] = mapped_column(Text)
    # Aparelho
    aparelho: Mapped[str] = mapped_column(String(20))  # fixo_metalico, fixo_estetico, autoligado, alinhador, movel
    arcadas: Mapped[str] = mapped_column(String(10), default="ambas")  # superior, inferior, ambas
    instalado_em: Mapped[date | None] = mapped_column(Date)
    previsao_meses: Mapped[int | None] = mapped_column(Integer)
    # Fim e contenção
    status: Mapped[str] = mapped_column(String(15), default="planejado")  # planejado, ativo, contencao, concluido, abandonado
    removido_em: Mapped[date | None] = mapped_column(Date)
    contencao: Mapped[str | None] = mapped_column(String(60))  # Hawley, 3x3 fixa, placa acetato...
    # Financeiro: mensalidade recorrente (gera Parcela via Orcamento ao aprovar)
    mensalidade: Mapped[int] = mapped_column(Integer, default=0)  # centavos
    dia_vencimento: Mapped[int | None] = mapped_column(Integer)  # 1..28
    orcamento_id: Mapped[int | None] = mapped_column(ForeignKey("orcamento.id"))
    arquivado: Mapped[bool] = mapped_column(Boolean, default=False)
    criado_em: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=agora)
    atualizado_em: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=agora, onupdate=agora)

    manutencoes: Mapped[list["ManutencaoOrto"]] = relationship(order_by="ManutencaoOrto.data")


class ManutencaoOrto(Base):
    """Consulta de manutenção (geralmente mensal). Imutável como a evolução: corrige-se com retificação."""

    __tablename__ = "orto_manutencao"
    id: Mapped[int] = mapped_column(primary_key=True)
    clinica_id: Mapped[int] = mapped_column(ForeignKey("clinica.id"), index=True)
    tratamento_id: Mapped[int] = mapped_column(ForeignKey("orto_tratamento.id"), index=True)
    consulta_id: Mapped[int | None] = mapped_column(ForeignKey("consulta.id"))  # liga com a agenda
    usuario_id: Mapped[int] = mapped_column(ForeignKey("usuario.id"))
    data: Mapped[date] = mapped_column(Date, index=True)
    fio_superior: Mapped[str | None] = mapped_column(String(40))  # ex.: "NiTi 0.014"
    fio_inferior: Mapped[str | None] = mapped_column(String(40))
    elasticos: Mapped[str | None] = mapped_column(String(80))  # ex.: "classe II 3/16 médio, 24h"
    procedimentos: Mapped[str | None] = mapped_column(Text)  # colagem, recolagem, ativação, IPR...
    braquetes_soltos: Mapped[str | None] = mapped_column(String(80))  # dentes, ex.: "13,24"
    higiene: Mapped[str | None] = mapped_column(String(10))  # boa, regular, ruim
    proximo_retorno: Mapped[date | None] = mapped_column(Date)
    observacao: Mapped[str | None] = mapped_column(Text)
    retifica_id: Mapped[int | None] = mapped_column(ForeignKey("orto_manutencao.id"))
    criado_em: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=agora)


class FotoOrto(Base):
    """Foto de documentação/evolução. O arquivo fica em Anexo; aqui só a classificação."""

    __tablename__ = "orto_foto"
    id: Mapped[int] = mapped_column(primary_key=True)
    clinica_id: Mapped[int] = mapped_column(ForeignKey("clinica.id"), index=True)
    tratamento_id: Mapped[int] = mapped_column(ForeignKey("orto_tratamento.id"), index=True)
    anexo_id: Mapped[int] = mapped_column(ForeignKey("anexo.id"))
    fase: Mapped[str] = mapped_column(String(10))  # inicial, evolucao, final
    tipo: Mapped[str] = mapped_column(String(20))  # frontal, lateral_d, lateral_e, oclusal_sup, oclusal_inf, perfil, sorriso, rx_panoramica, telerradiografia
    data: Mapped[date] = mapped_column(Date)


# ---------- Implantodontia ----------


class PlanoImplante(Base):
    """Um implante planejado/instalado num dente (FDI). Acompanha as etapas até a prótese."""

    __tablename__ = "implante_plano"
    id: Mapped[int] = mapped_column(primary_key=True)
    clinica_id: Mapped[int] = mapped_column(ForeignKey("clinica.id"), index=True)
    paciente_id: Mapped[int] = mapped_column(ForeignKey("paciente.id"), index=True)
    dentista_id: Mapped[int] = mapped_column(ForeignKey("usuario.id"))
    dente: Mapped[int] = mapped_column(Integer)  # posição FDI
    item_orcamento_id: Mapped[int | None] = mapped_column(ForeignKey("item_orcamento.id"))
    # Planejamento
    tipo_osso: Mapped[str | None] = mapped_column(String(5))  # D1..D4 (Misch)
    enxerto: Mapped[str | None] = mapped_column(String(60))  # nenhum, autógeno, xenógeno, levantamento de seio...
    protocolo: Mapped[str] = mapped_column(String(15), default="convencional")  # convencional, carga_imediata
    # Etapas: planejado -> instalado -> osseointegracao -> reabertura -> moldagem -> protese_instalada | perdido
    status: Mapped[str] = mapped_column(String(20), default="planejado")
    instalado_em: Mapped[date | None] = mapped_column(Date)
    torque_ncm: Mapped[int | None] = mapped_column(Integer)
    isq: Mapped[int | None] = mapped_column(Integer)  # estabilidade (Osstell), opcional
    liberado_protese_em: Mapped[date | None] = mapped_column(Date)  # fim previsto da osseointegração (alerta)
    protese_instalada_em: Mapped[date | None] = mapped_column(Date)
    tipo_protese: Mapped[str | None] = mapped_column(String(30))  # coroa_parafusada, coroa_cimentada, protocolo, overdenture
    observacao: Mapped[str | None] = mapped_column(Text)
    arquivado: Mapped[bool] = mapped_column(Boolean, default=False)
    criado_em: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=agora)
    atualizado_em: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=agora, onupdate=agora)

    componentes: Mapped[list["ComponenteImplante"]] = relationship()
    etapas: Mapped[list["EtapaImplante"]] = relationship(order_by="EtapaImplante.data")


class ComponenteImplante(Base):
    """Rastreabilidade (Anvisa): marca, lote e validade de cada peça instalada. Não se apaga."""

    __tablename__ = "implante_componente"
    id: Mapped[int] = mapped_column(primary_key=True)
    clinica_id: Mapped[int] = mapped_column(ForeignKey("clinica.id"), index=True)
    plano_id: Mapped[int] = mapped_column(ForeignKey("implante_plano.id"), index=True)
    tipo: Mapped[str] = mapped_column(String(20))  # implante, cicatrizador, pilar, parafuso, enxerto, membrana
    marca: Mapped[str] = mapped_column(String(60))
    modelo: Mapped[str | None] = mapped_column(String(80))  # ex.: "Cone Morse 3.5x11.5"
    lote: Mapped[str] = mapped_column(String(40), index=True)  # busca por lote em caso de recall
    validade: Mapped[date | None] = mapped_column(Date)
    registro_anvisa: Mapped[str | None] = mapped_column(String(20))
    criado_em: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=agora)


class EtapaImplante(Base):
    """Registro de cada etapa (cirurgia, reabertura, moldagem, prova, instalação, controle) e do laboratório."""

    __tablename__ = "implante_etapa"
    id: Mapped[int] = mapped_column(primary_key=True)
    clinica_id: Mapped[int] = mapped_column(ForeignKey("clinica.id"), index=True)
    plano_id: Mapped[int] = mapped_column(ForeignKey("implante_plano.id"), index=True)
    consulta_id: Mapped[int | None] = mapped_column(ForeignKey("consulta.id"))
    usuario_id: Mapped[int] = mapped_column(ForeignKey("usuario.id"))
    data: Mapped[date] = mapped_column(Date)
    etapa: Mapped[str] = mapped_column(String(20))  # cirurgia, reabertura, moldagem, prova, instalacao_protese, controle
    descricao: Mapped[str | None] = mapped_column(Text)
    # Laboratório de prótese (quando a etapa envolve)
    laboratorio: Mapped[str | None] = mapped_column(String(120))
    enviado_lab_em: Mapped[date | None] = mapped_column(Date)
    retorno_lab_em: Mapped[date | None] = mapped_column(Date)
    custo_lab: Mapped[int | None] = mapped_column(Integer)  # centavos
    criado_em: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=agora)
