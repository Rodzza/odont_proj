"""Modelo de dados. Toda tabela de negócio tem clinica_id: hoje há um consultório; amanhã, SaaS."""
import enum
from datetime import date, datetime, timezone

from sqlalchemy import Boolean, Date, DateTime, Enum, ForeignKey, Index, Integer, String, Text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from .db import Base


def agora() -> datetime:
    return datetime.now(timezone.utc)


class Clinica(Base):
    __tablename__ = "clinica"
    id: Mapped[int] = mapped_column(primary_key=True)
    nome: Mapped[str] = mapped_column(String(120))
    fuso: Mapped[str] = mapped_column(String(40), default="America/Belem")
    criado_em: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=agora)


class Usuario(Base):
    __tablename__ = "usuario"
    id: Mapped[int] = mapped_column(primary_key=True)
    clinica_id: Mapped[int] = mapped_column(ForeignKey("clinica.id"), index=True)
    nome: Mapped[str] = mapped_column(String(120))
    email: Mapped[str] = mapped_column(String(254), unique=True, index=True)
    senha_hash: Mapped[str] = mapped_column(String(255))
    cro: Mapped[str | None] = mapped_column(String(30))
    ativo: Mapped[bool] = mapped_column(Boolean, default=True)
    criado_em: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=agora)


class VersaoSessao(Base):
    """Permite invalidar sessões no servidor sem guardar cada token. O JWT carrega a versão (`sv`)
    de quando foi emitido; ao sair ou trocar a senha, a versão do usuário sobe e todo token com
    versão anterior deixa de valer. Tabela nova (criada pelo create_all); não mexe nas existentes."""
    __tablename__ = "versao_sessao"
    usuario_id: Mapped[int] = mapped_column(ForeignKey("usuario.id"), primary_key=True)
    versao: Mapped[int] = mapped_column(Integer, default=0)
    atualizado_em: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=agora, onupdate=agora)


class Paciente(Base):
    __tablename__ = "paciente"
    id: Mapped[int] = mapped_column(primary_key=True)
    clinica_id: Mapped[int] = mapped_column(ForeignKey("clinica.id"), index=True)
    nome: Mapped[str] = mapped_column(String(160))
    cpf: Mapped[str | None] = mapped_column(String(11))
    nascimento: Mapped[date | None] = mapped_column(Date)
    telefone: Mapped[str | None] = mapped_column(String(20))
    email: Mapped[str | None] = mapped_column(String(254))
    endereco: Mapped[str | None] = mapped_column(String(255))
    responsavel: Mapped[str | None] = mapped_column(String(160))
    observacoes: Mapped[str | None] = mapped_column(Text)
    # Prontuário não se apaga (guarda mínima legal): paciente é só arquivado.
    arquivado: Mapped[bool] = mapped_column(Boolean, default=False)
    criado_em: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=agora)
    atualizado_em: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=agora, onupdate=agora)

    consultas: Mapped[list["Consulta"]] = relationship(back_populates="paciente")

    __table_args__ = (Index("ix_paciente_clinica_cpf", "clinica_id", "cpf", unique=True),)


class StatusConsulta(str, enum.Enum):
    agendada = "agendada"
    confirmada = "confirmada"
    atendida = "atendida"
    faltou = "faltou"
    cancelada = "cancelada"


class Consulta(Base):
    __tablename__ = "consulta"
    id: Mapped[int] = mapped_column(primary_key=True)
    clinica_id: Mapped[int] = mapped_column(ForeignKey("clinica.id"), index=True)
    paciente_id: Mapped[int] = mapped_column(ForeignKey("paciente.id"), index=True)
    # Horário de parede no fuso do consultório (sem fuso no banco).
    inicio: Mapped[datetime] = mapped_column(DateTime, index=True)
    duracao_min: Mapped[int] = mapped_column(Integer, default=30)
    procedimento: Mapped[str | None] = mapped_column(String(160))
    status: Mapped[StatusConsulta] = mapped_column(Enum(StatusConsulta, native_enum=False, length=12), default=StatusConsulta.agendada)
    observacoes: Mapped[str | None] = mapped_column(Text)
    criado_em: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=agora)
    atualizado_em: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=agora, onupdate=agora)

    paciente: Mapped[Paciente] = relationship(back_populates="consultas")


class Auditoria(Base):
    """Quem viu ou mudou dado de paciente, e quando (LGPD: dado de saúde)."""

    __tablename__ = "auditoria"
    id: Mapped[int] = mapped_column(primary_key=True)
    clinica_id: Mapped[int] = mapped_column(ForeignKey("clinica.id"), index=True)
    usuario_id: Mapped[int | None] = mapped_column(ForeignKey("usuario.id"))
    acao: Mapped[str] = mapped_column(String(40))
    entidade: Mapped[str] = mapped_column(String(40))
    entidade_id: Mapped[int | None] = mapped_column(Integer)
    ip: Mapped[str | None] = mapped_column(String(45))
    em: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=agora, index=True)


# ---------- Fase 2: prontuário ----------


class Anamnese(Base):
    """Uma por paciente; cada alteração fica na auditoria."""

    __tablename__ = "anamnese"
    id: Mapped[int] = mapped_column(primary_key=True)
    clinica_id: Mapped[int] = mapped_column(ForeignKey("clinica.id"), index=True)
    paciente_id: Mapped[int] = mapped_column(ForeignKey("paciente.id"), unique=True)
    respostas: Mapped[str] = mapped_column(Text, default="{}")  # JSON validado em schemas.AnamneseIn
    atualizado_por: Mapped[int | None] = mapped_column(ForeignKey("usuario.id"))
    atualizado_em: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=agora, onupdate=agora)


class Evolucao(Base):
    """Anotação clínica. Imutável: não se edita nem se apaga; corrige-se com uma retificação."""

    __tablename__ = "evolucao"
    id: Mapped[int] = mapped_column(primary_key=True)
    clinica_id: Mapped[int] = mapped_column(ForeignKey("clinica.id"), index=True)
    paciente_id: Mapped[int] = mapped_column(ForeignKey("paciente.id"), index=True)
    usuario_id: Mapped[int] = mapped_column(ForeignKey("usuario.id"))
    texto: Mapped[str] = mapped_column(Text)
    dentes: Mapped[str | None] = mapped_column(String(120))  # ex.: "16,17"
    retifica_id: Mapped[int | None] = mapped_column(ForeignKey("evolucao.id"))
    criado_em: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=agora, index=True)


class Dente(Base):
    """Situação atual de um dente no odontograma (numeração FDI) e de cada face."""

    __tablename__ = "dente"
    id: Mapped[int] = mapped_column(primary_key=True)
    clinica_id: Mapped[int] = mapped_column(ForeignKey("clinica.id"), index=True)
    paciente_id: Mapped[int] = mapped_column(ForeignKey("paciente.id"), index=True)
    numero: Mapped[int] = mapped_column(Integer)
    situacao: Mapped[str] = mapped_column(String(20), default="higido")
    faces: Mapped[str] = mapped_column(String(200), default="{}")  # JSON {"O": "carie", ...}
    observacao: Mapped[str | None] = mapped_column(String(500))
    atualizado_em: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=agora, onupdate=agora)

    __table_args__ = (Index("ix_dente_paciente_numero", "paciente_id", "numero", unique=True),)


class Anexo(Base):
    __tablename__ = "anexo"
    id: Mapped[int] = mapped_column(primary_key=True)
    clinica_id: Mapped[int] = mapped_column(ForeignKey("clinica.id"), index=True)
    paciente_id: Mapped[int] = mapped_column(ForeignKey("paciente.id"), index=True)
    usuario_id: Mapped[int] = mapped_column(ForeignKey("usuario.id"))
    nome: Mapped[str] = mapped_column(String(200))
    descricao: Mapped[str | None] = mapped_column(String(300))
    tipo: Mapped[str] = mapped_column(String(60))
    tamanho: Mapped[int] = mapped_column(Integer)
    chave: Mapped[str] = mapped_column(String(120), unique=True)  # nome no armazenamento (aleatório)
    arquivado: Mapped[bool] = mapped_column(Boolean, default=False)
    criado_em: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=agora, index=True)


class Periodontograma(Base):
    """Exame periodontal datado: 6 sítios por dente (PS, margem, sangramento, supuração, placa), mobilidade e furca.
    Vários por paciente, para comparar a evolução entre exames."""

    __tablename__ = "periodontograma"
    id: Mapped[int] = mapped_column(primary_key=True)
    clinica_id: Mapped[int] = mapped_column(ForeignKey("clinica.id"), index=True)
    paciente_id: Mapped[int] = mapped_column(ForeignKey("paciente.id"), index=True)
    usuario_id: Mapped[int] = mapped_column(ForeignKey("usuario.id"))
    data: Mapped[date] = mapped_column(Date)
    dentes: Mapped[str] = mapped_column(Text, default="{}")  # JSON validado em schemas.PeriodontogramaIn
    observacao: Mapped[str | None] = mapped_column(Text)
    arquivado: Mapped[bool] = mapped_column(Boolean, default=False)
    criado_em: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=agora)
    atualizado_em: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=agora, onupdate=agora)


# ---------- Fase 3: financeiro ----------
# Valores sempre em centavos (inteiros): nada de float com dinheiro.


class Procedimento(Base):
    """Tabela de preços do consultório."""

    __tablename__ = "procedimento"
    id: Mapped[int] = mapped_column(primary_key=True)
    clinica_id: Mapped[int] = mapped_column(ForeignKey("clinica.id"), index=True)
    nome: Mapped[str] = mapped_column(String(120))
    valor: Mapped[int] = mapped_column(Integer, default=0)
    # Liga o procedimento a uma marcação do odontograma para sugerir orçamento ("restauracao", "extracao").
    sugere: Mapped[str | None] = mapped_column(String(20))
    ativo: Mapped[bool] = mapped_column(Boolean, default=True)


class Orcamento(Base):
    """Plano de tratamento com preço. Depois de aprovado, os itens não mudam (vira contrato)."""

    __tablename__ = "orcamento"
    id: Mapped[int] = mapped_column(primary_key=True)
    clinica_id: Mapped[int] = mapped_column(ForeignKey("clinica.id"), index=True)
    paciente_id: Mapped[int] = mapped_column(ForeignKey("paciente.id"), index=True)
    usuario_id: Mapped[int] = mapped_column(ForeignKey("usuario.id"))
    status: Mapped[str] = mapped_column(String(12), default="aberto")  # aberto, aprovado, recusado, cancelado
    origem_id: Mapped[int | None] = mapped_column(ForeignKey("orcamento.id"))  # "orçamento restante" de outro
    desconto: Mapped[int] = mapped_column(Integer, default=0)
    observacoes: Mapped[str | None] = mapped_column(Text)
    aprovado_em: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    criado_em: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=agora, index=True)

    itens: Mapped[list["ItemOrcamento"]] = relationship(cascade="all, delete-orphan", order_by="ItemOrcamento.id", foreign_keys="ItemOrcamento.orcamento_id")
    parcelas: Mapped[list["Parcela"]] = relationship(order_by="Parcela.numero")


class ItemOrcamento(Base):
    """Item de orçamento. Depois de aprovado é um tratamento a fazer; pode existir sem orçamento (tratamento avulso)."""

    __tablename__ = "item_orcamento"
    id: Mapped[int] = mapped_column(primary_key=True)
    clinica_id: Mapped[int] = mapped_column(ForeignKey("clinica.id"), index=True)
    paciente_id: Mapped[int] = mapped_column(ForeignKey("paciente.id"), index=True)
    orcamento_id: Mapped[int | None] = mapped_column(ForeignKey("orcamento.id"), index=True)
    descricao: Mapped[str] = mapped_column(String(160))
    dente: Mapped[int | None] = mapped_column(Integer)
    faces: Mapped[str | None] = mapped_column(String(5))  # ex.: "MV"
    valor: Mapped[int] = mapped_column(Integer, default=0)
    quantidade: Mapped[int] = mapped_column(Integer, default=1)
    dentista_id: Mapped[int | None] = mapped_column(ForeignKey("usuario.id"))
    feito: Mapped[bool] = mapped_column(Boolean, default=False)
    feito_em: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    criado_em: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=agora)


class Parcela(Base):
    """Conta a receber. Pagamento não se apaga: errou, estorna (fica na auditoria)."""

    __tablename__ = "parcela"
    id: Mapped[int] = mapped_column(primary_key=True)
    clinica_id: Mapped[int] = mapped_column(ForeignKey("clinica.id"), index=True)
    orcamento_id: Mapped[int] = mapped_column(ForeignKey("orcamento.id"), index=True)
    paciente_id: Mapped[int] = mapped_column(ForeignKey("paciente.id"), index=True)
    numero: Mapped[int] = mapped_column(Integer)
    vencimento: Mapped[date] = mapped_column(Date, index=True)
    valor: Mapped[int] = mapped_column(Integer)
    pago_em: Mapped[date | None] = mapped_column(Date, index=True)
    forma: Mapped[str | None] = mapped_column(String(20))
    cancelada: Mapped[bool] = mapped_column(Boolean, default=False)


class TourVisto(Base):
    """Usuário que já viu (ou pulou) o tour de boas-vindas. Sem linha = mostra o tour no próximo acesso."""

    __tablename__ = "tour_visto"
    usuario_id: Mapped[int] = mapped_column(ForeignKey("usuario.id"), primary_key=True)
    visto_em: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=agora)


class PerfilClinica(Base):
    """Respostas do onboarding guiado, uma linha por consultório. Personalizam a tela Início e
    medem o funil (conclusão, início do teste, conversão para pago) por objetivo escolhido.
    Sem linha = consultório ainda não passou pelo onboarding."""

    __tablename__ = "perfil_clinica"
    clinica_id: Mapped[int] = mapped_column(ForeignKey("clinica.id"), primary_key=True)
    respostas: Mapped[str] = mapped_column(Text, default="{}")  # JSON validado em routers/onboarding.Respostas
    objetivo: Mapped[str | None] = mapped_column(String(20), index=True)  # cópia de respostas.objetivo, para medir
    etapa: Mapped[str] = mapped_column(String(20), default="acolhimento")  # tela onde parou; "fim" = saiu do fluxo
    equipe: Mapped[str] = mapped_column(Text, default="[]")  # quem a clínica quer convidar (JSON)
    config_feita: Mapped[str] = mapped_column(String(80), default="")  # "agenda,equipe,lembretes"
    iniciado_em: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=agora)
    plano_visto_em: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))  # respondeu tudo e viu o plano
    teste_iniciado_em: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    teste_ate: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    config_concluida_em: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    primeira_vitoria_em: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    atualizado_por: Mapped[int | None] = mapped_column(ForeignKey("usuario.id"))
    atualizado_em: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=agora, onupdate=agora)


# ---------- Assinatura do paciente e TCLE ----------
# Tabelas novas (criadas pelo create_all); não mexem nas existentes.


class AssinaturaPaciente(Base):
    """Assinatura desenhada na tela pelo paciente (ou responsável) num documento do prontuário.

    É um REGISTRO DE APOIO, não assinatura digital qualificada (ICP-Brasil): guarda as evidências
    (imagem, data/hora, IP, aparelho, quem colheu e o hash do conteúdo assinado) para o modelo
    híbrido — o documento é impresso e arquivado. Imutável: não se edita nem se apaga. Um documento
    tem no máximo uma assinatura; para mudar o conteúdo, cria-se uma nova versão do documento.
    """

    __tablename__ = "assinatura_paciente"
    id: Mapped[int] = mapped_column(primary_key=True)
    clinica_id: Mapped[int] = mapped_column(ForeignKey("clinica.id"), index=True)
    paciente_id: Mapped[int] = mapped_column(ForeignKey("paciente.id"), index=True)
    documento: Mapped[str] = mapped_column(String(12))  # "evolucao" | "termo"
    documento_id: Mapped[int] = mapped_column(Integer)
    assinante: Mapped[str] = mapped_column(String(12))  # "paciente" | "responsavel"
    nome_assinante: Mapped[str] = mapped_column(String(160))
    declaracao: Mapped[str] = mapped_column(String(500))  # texto que o assinante confirmou
    chave_imagem: Mapped[str] = mapped_column(String(120), unique=True)  # PNG no armazenamento privado
    hash_conteudo: Mapped[str] = mapped_column(String(64))  # SHA-256 do documento no momento da assinatura
    hash_imagem: Mapped[str] = mapped_column(String(64))
    ip: Mapped[str | None] = mapped_column(String(45))
    aparelho: Mapped[str | None] = mapped_column(String(300))  # User-Agent
    registrado_por: Mapped[int] = mapped_column(ForeignKey("usuario.id"))
    criado_em: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=agora)

    __table_args__ = (Index("ix_assinatura_documento", "documento", "documento_id", unique=True),)


class ModeloTermo(Base):
    """Texto do TCLE do consultório, com campos {{...}} preenchidos com os dados do paciente.
    Sem linha = usa o modelo padrão do sistema. Mudar o modelo não altera termos já gerados."""

    __tablename__ = "modelo_termo"
    clinica_id: Mapped[int] = mapped_column(ForeignKey("clinica.id"), primary_key=True)
    titulo: Mapped[str] = mapped_column(String(160))
    texto: Mapped[str] = mapped_column(Text)
    atualizado_por: Mapped[int | None] = mapped_column(ForeignKey("usuario.id"))
    atualizado_em: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=agora, onupdate=agora)


class TermoConsentimento(Base):
    """TCLE gerado para um paciente. Imutável depois de criado: para mudar, gera-se uma nova versão
    (substitui_id aponta para a anterior, que continua no prontuário marcada como substituída)."""

    __tablename__ = "termo_consentimento"
    id: Mapped[int] = mapped_column(primary_key=True)
    clinica_id: Mapped[int] = mapped_column(ForeignKey("clinica.id"), index=True)
    paciente_id: Mapped[int] = mapped_column(ForeignKey("paciente.id"), index=True)
    orcamento_id: Mapped[int | None] = mapped_column(ForeignKey("orcamento.id"))
    substitui_id: Mapped[int | None] = mapped_column(ForeignKey("termo_consentimento.id"))
    versao: Mapped[int] = mapped_column(Integer, default=1)
    titulo: Mapped[str] = mapped_column(String(160))
    texto: Mapped[str] = mapped_column(Text)
    usuario_id: Mapped[int] = mapped_column(ForeignKey("usuario.id"))
    criado_em: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=agora, index=True)


# ---------- Fase 4: IA ----------


class AnaliseIA(Base):
    """Resultado guardado de uma função de IA (triagem, leitura de anexo, resumo).
    É apoio à decisão: o dentista confere; nada aqui altera o prontuário sozinho."""

    __tablename__ = "analise_ia"
    id: Mapped[int] = mapped_column(primary_key=True)
    clinica_id: Mapped[int] = mapped_column(ForeignKey("clinica.id"), index=True)
    paciente_id: Mapped[int] = mapped_column(ForeignKey("paciente.id"), index=True)
    usuario_id: Mapped[int] = mapped_column(ForeignKey("usuario.id"))
    tipo: Mapped[str] = mapped_column(String(20))  # triagem | anexo | resumo
    anexo_id: Mapped[int | None] = mapped_column(ForeignKey("anexo.id"), index=True)
    entrada: Mapped[str | None] = mapped_column(Text)
    resultado: Mapped[str] = mapped_column(Text)  # JSON
    modelo: Mapped[str] = mapped_column(String(60))
    criado_em: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=agora, index=True)
