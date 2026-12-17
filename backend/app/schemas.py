import re
from datetime import date, datetime, timezone
from typing import Annotated, Any, Literal

from pydantic import AfterValidator, BaseModel, ConfigDict, EmailStr, Field, field_validator, model_validator

from .models import StatusConsulta


def _utc(v: datetime | None) -> datetime | None:
    """Momentos gravados em UTC. O SQLite devolve sem fuso; marca como UTC para o navegador converter."""
    return v.replace(tzinfo=timezone.utc) if v and v.tzinfo is None else v


Momento = Annotated[datetime, AfterValidator(_utc)]


def _so_digitos(v: str | None) -> str | None:
    if v is None:
        return None
    d = re.sub(r"\D", "", v)
    return d or None


def cpf_valido(cpf: str) -> bool:
    if len(cpf) != 11 or cpf == cpf[0] * 11:
        return False
    for n in (9, 10):
        soma = sum(int(cpf[i]) * (n + 1 - i) for i in range(n))
        dig = (soma * 10) % 11 % 10
        if dig != int(cpf[n]):
            return False
    return True


class Login(BaseModel):
    email: EmailStr
    senha: str = Field(min_length=1, max_length=200)


class TokenOut(BaseModel):
    token: str
    nome: str
    clinica: str
    papel: str = "dentista"  # dentista | secretaria (lgpd.py): a tela esconde o que o servidor já bloqueia


class Desafio2FA(BaseModel):
    """Senha certa de quem ligou a verificação em duas etapas: falta o código (POST /auth/2fa/entrar)."""
    precisa_2fa: bool = True
    desafio: str


class UsuarioOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    nome: str
    email: str
    cro: str | None
    papel: str = "dentista"


class PacienteIn(BaseModel):
    nome: str = Field(min_length=2, max_length=160)
    cpf: str | None = None
    nascimento: date | None = None
    telefone: str | None = Field(default=None, max_length=30)
    email: EmailStr | None = None
    endereco: str | None = Field(default=None, max_length=255)
    responsavel: str | None = Field(default=None, max_length=160)
    observacoes: str | None = Field(default=None, max_length=5000)

    @field_validator("nome")
    @classmethod
    def _nome(cls, v: str) -> str:
        v = " ".join(v.split())
        if len(v) < 2:
            raise ValueError("Nome muito curto.")
        return v

    @field_validator("cpf")
    @classmethod
    def _cpf(cls, v: str | None) -> str | None:
        v = _so_digitos(v)
        if v and not cpf_valido(v):
            raise ValueError("CPF inválido.")
        return v

    @field_validator("telefone")
    @classmethod
    def _tel(cls, v: str | None) -> str | None:
        v = _so_digitos(v)
        if v and not 10 <= len(v) <= 13:
            raise ValueError("Telefone inválido. Use DDD + número.")
        return v

    @field_validator("nascimento")
    @classmethod
    def _nasc(cls, v: date | None) -> date | None:
        if v and (v > date.today() or v.year < 1900):
            raise ValueError("Data de nascimento inválida.")
        return v


class PacienteOut(PacienteIn):
    model_config = ConfigDict(from_attributes=True)
    id: int
    arquivado: bool
    criado_em: Momento


class PacienteResumo(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    nome: str
    telefone: str | None
    nascimento: date | None
    arquivado: bool


class ConsultaIn(BaseModel):
    paciente_id: int
    inicio: datetime
    duracao_min: int = Field(default=30, ge=10, le=480)
    procedimento: str | None = Field(default=None, max_length=160)
    status: StatusConsulta = StatusConsulta.agendada
    observacoes: str | None = Field(default=None, max_length=5000)

    @field_validator("inicio")
    @classmethod
    def _sem_fuso(cls, v: datetime) -> datetime:
        # Agenda usa o horário de parede do consultório.
        return v.replace(tzinfo=None, second=0, microsecond=0)


class ConsultaStatus(BaseModel):
    status: StatusConsulta


class ConsultaOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    paciente_id: int
    paciente_nome: str
    paciente_telefone: str | None
    inicio: datetime
    duracao_min: int
    procedimento: str | None
    status: StatusConsulta
    observacoes: str | None


# ---------- Fase 2: prontuário ----------

# Anamnese no formato do prontuário odontológico padrão (ficha em papel usada pelas dentistas):
# identificação complementar, anamnese médica, problemas de saúde, odontológica, oclusão,
# atividade física, declaração do paciente e exame físico / condições dentárias.
# Fica tudo no JSON de Anamnese.respostas: campo novo não precisa de migração.

Resposta = Literal["sim", "nao", "nao_sei"]

# Problemas de saúde que já teve (cada um: sim / não / não sei)
SAUDE = (
    "hepatite", "tuberculose", "artrite", "asma", "reumatismo", "febre_reumatica", "disturbio_pressao",
    "marcapasso", "protese_cardiaca", "doenca_dermatologica", "sinusite", "anemia", "epilepsia",
    "ulcera_estomacal", "neoplasias", "problemas_renais",
)
# Oclusão (cada um: sim / não / não sei)
OCLUSAO = (
    "dentes_abalados", "dente_mudou_lugar", "espacos_novos", "dor_rosto_manha", "dor_cabeca",
    "morde_objetos", "ruido_abrir_mastigar", "dificuldade_abrir_boca", "toque_prematuro",
)
# Condições fora da ficha padrão que o app já marcava antes (continuam aceitas)
DOENCAS = (
    "diabetes", "hipertensao", "cardiopatia", "asma", "epilepsia", "hepatite", "problemas_renais",
    "disturbio_coagulacao", "osteoporose", "ansiedade",
)
_DOENCAS_QUE_VIRARAM_PERGUNTA = {"asma", "epilepsia", "hepatite", "problemas_renais"}

_TRI_STATE = (
    "toma_medicamento", "tem_alergia", "falta_de_ar", "diabetes", "cicatrizacao_complicada", "fez_cirurgia",
    "gestante", "reacao_anestesia", "dor_dentes_gengiva", "gosto_ruim_boca_seca", "dor_estalo_maxilar",
    "range_dentes", "ferida_face_labios", "fumante", "atividade_fisica",
)


def _texto(n: int):
    return Field(default=None, max_length=n)


class AnamneseIn(BaseModel):
    # Identificação complementar (o que o cadastro do paciente ainda não tem)
    numero_prontuario: str | None = _texto(30)
    rg: str | None = _texto(30)
    rg_orgao: str | None = _texto(30)
    sexo: Literal["M", "F"] | None = None
    naturalidade: str | None = _texto(80)
    nacionalidade: str | None = _texto(80)
    estado_civil: str | None = _texto(40)
    profissao: str | None = _texto(80)
    celular: str | None = _texto(30)
    endereco_profissional: str | None = _texto(255)
    indicado_por: str | None = _texto(160)
    convenio: str | None = _texto(80)
    convenio_inscricao: str | None = _texto(40)

    # Anamnese médica
    toma_medicamento: Resposta | None = None
    medicamentos: str | None = _texto(1000)
    tem_alergia: Resposta | None = None
    alergias: str | None = _texto(1000)
    pressao: Literal["normal", "alta", "baixa", "controlada"] | None = None
    problema_coracao: str | None = _texto(500)
    falta_de_ar: Resposta | None = None
    diabetes: Resposta | None = None
    sangramento_excessivo: bool | None = None  # quando se corta: normal (False) / excessivo (True)
    cicatrizacao_complicada: Resposta | None = None
    fez_cirurgia: Resposta | None = None
    cirurgias: str | None = _texto(500)
    gestante: Resposta | None = None
    gestante_semanas: int | None = Field(default=None, ge=0, le=45)
    saude: dict[str, Resposta] = Field(default_factory=dict)
    disturbio_pressao_qual: str | None = _texto(300)
    doenca_dermatologica_qual: str | None = _texto(300)
    doencas: list[str] = Field(default_factory=list)
    outras_doencas: str | None = _texto(1000)

    # Anamnese odontológica
    queixa_principal: str | None = _texto(1000)
    reacao_anestesia: Resposta | None = None
    reacao_anestesia_qual: str | None = _texto(300)
    ultimo_tratamento: str | None = _texto(200)
    dor_dentes_gengiva: Resposta | None = None
    gengiva_sangra: Literal["sim", "nao", "durante_higiene", "as_vezes"] | None = None
    gosto_ruim_boca_seca: Resposta | None = None
    escovacoes_dia: int | None = Field(default=None, ge=0, le=20)
    fio_dental: Literal["diariamente", "as_vezes", "nao_usa"] | None = None
    dor_estalo_maxilar: Resposta | None = None
    range_dentes: Resposta | None = None
    ferida_face_labios: Resposta | None = None
    fumante: Resposta | None = None
    fumo_quantidade: str | None = _texto(80)
    oclusao: dict[str, Resposta] = Field(default_factory=dict)

    # Atividade física
    atividade_fisica: Resposta | None = None
    atividade_qual: str | None = _texto(120)
    atividade_frequencia: Literal["1x", "2x", "3x", "4x", "5x"] | None = None
    atividade_duracao: Literal["30min_1h", "1h_2h", "mais_2h"] | None = None
    altura_cm: int | None = Field(default=None, ge=30, le=250)
    peso_kg: float | None = Field(default=None, ge=1, le=400)

    # Declaração do paciente (a assinatura continua no papel, se a dentista quiser imprimir)
    declaracao_confirmada: bool | None = None

    # Exame físico e condições dentárias
    estado_geral: str | None = _texto(200)
    frequencia_cardiaca: int | None = Field(default=None, ge=20, le=250)
    pressao_arterial: str | None = _texto(20)  # PA em repouso, ex.: 12/8
    condicoes_pre_data: date | None = None
    condicoes_pre: str | None = _texto(5000)
    condicoes_pos_data: date | None = None
    condicoes_pos: str | None = _texto(5000)
    observacoes: str | None = _texto(3000)

    @model_validator(mode="before")
    @classmethod
    def _versao_anterior(cls, v: Any) -> Any:
        """Anamneses salvas antes deste formato: sim/não virava True/False e algumas doenças eram lista."""
        if not isinstance(v, dict):
            return v
        v = dict(v)
        for k in _TRI_STATE:
            if v.get(k) is True:
                v[k] = "sim"
            elif v.get(k) is False:
                v[k] = "nao"
        doencas = v.get("doencas")
        if isinstance(doencas, list):
            saude = dict(v.get("saude") or {})
            resto = []
            for d in doencas:
                if d == "diabetes":
                    if v.get("diabetes") is None:
                        v["diabetes"] = "sim"
                elif d in _DOENCAS_QUE_VIRARAM_PERGUNTA:
                    saude.setdefault(d, "sim")
                else:
                    resto.append(d)
            v["doencas"], v["saude"] = resto, saude
        return v

    @field_validator("doencas")
    @classmethod
    def _doencas(cls, v: list[str]) -> list[str]:
        desconhecidas = [d for d in v if d not in DOENCAS]
        if desconhecidas:
            raise ValueError(f"Condição desconhecida: {desconhecidas[0]}")
        return sorted(set(v))

    @field_validator("saude")
    @classmethod
    def _saude(cls, v: dict[str, str]) -> dict[str, str]:
        desconhecidas = [k for k in v if k not in SAUDE]
        if desconhecidas:
            raise ValueError(f"Problema de saúde desconhecido: {desconhecidas[0]}")
        return v

    @field_validator("oclusao")
    @classmethod
    def _oclusao(cls, v: dict[str, str]) -> dict[str, str]:
        desconhecidas = [k for k in v if k not in OCLUSAO]
        if desconhecidas:
            raise ValueError(f"Pergunta de oclusão desconhecida: {desconhecidas[0]}")
        return v


class AnamneseOut(AnamneseIn):
    atualizado_em: Momento | None = None
    alertas: list[str] = Field(default_factory=list)


class EvolucaoIn(BaseModel):
    texto: str = Field(min_length=3, max_length=10000)
    dentes: list[int] = Field(default_factory=list, max_length=32)
    retifica_id: int | None = None

    @field_validator("dentes")
    @classmethod
    def _dentes(cls, v: list[int]) -> list[int]:
        for n in v:
            if n not in DENTES_VALIDOS:
                raise ValueError(f"Dente {n} não existe na numeração FDI.")
        return sorted(set(v))


class AssinaturaIn(BaseModel):
    """Assinatura desenhada na tela. `imagem` é um PNG em data URL (data:image/png;base64,...)."""

    imagem: str = Field(min_length=30, max_length=400_000)
    assinante: Literal["paciente", "responsavel"] = "paciente"
    nome_assinante: str = Field(min_length=2, max_length=160)
    confirmo: bool  # marcou "li e concordo" / "confirmo que o procedimento foi realizado"

    @field_validator("nome_assinante")
    @classmethod
    def _nome(cls, v: str) -> str:
        v = " ".join(v.split())
        if len(v) < 2:
            raise ValueError("Informe o nome de quem assina.")
        return v

    @field_validator("confirmo")
    @classmethod
    def _confirmo(cls, v: bool) -> bool:
        if not v:
            raise ValueError("A pessoa precisa confirmar a declaração antes de assinar.")
        return v


class AssinaturaOut(BaseModel):
    id: int
    assinante: str
    nome_assinante: str
    declaracao: str
    assinado_em: Momento
    registrado_por: str
    ip: str | None
    aparelho: str | None
    hash_conteudo: str
    hash_imagem: str
    integro: bool  # o conteúdo atual ainda bate com o hash gravado na assinatura


class EvolucaoOut(BaseModel):
    id: int
    texto: str
    dentes: list[int]
    retifica_id: int | None
    retificada_por: int | None = None
    autor: str
    criado_em: Momento
    assinatura: AssinaturaOut | None = None


class ModeloTermoIn(BaseModel):
    titulo: str = Field(min_length=3, max_length=160)
    texto: str = Field(min_length=20, max_length=30000)


class ModeloTermoOut(ModeloTermoIn):
    padrao: bool  # ainda é o texto padrão do sistema (o consultório não personalizou)
    titulo_padrao: str
    texto_padrao: str
    campos: dict[str, str]  # {{campo}} disponíveis -> o que entra no lugar
    atualizado_em: Momento | None = None


class TermoPrevia(BaseModel):
    titulo: str
    texto: str
    orcamento_id: int | None


class TermoIn(BaseModel):
    titulo: str = Field(min_length=3, max_length=160)
    texto: str = Field(min_length=20, max_length=30000)
    orcamento_id: int | None = None
    substitui_id: int | None = None


class TermoOut(BaseModel):
    id: int
    paciente_id: int
    orcamento_id: int | None
    versao: int
    substitui_id: int | None
    substituido_por: int | None = None
    titulo: str
    texto: str
    autor: str
    autor_cro: str | None = None
    criado_em: Momento
    assinatura: AssinaturaOut | None = None


PERMANENTES = [q * 10 + n for q in (1, 2, 3, 4) for n in range(1, 9)]
DECIDUOS = [q * 10 + n for q in (5, 6, 7, 8) for n in range(1, 6)]
DENTES_VALIDOS = frozenset(PERMANENTES + DECIDUOS)
SITUACOES_DENTE = ("higido", "ausente", "extrair", "implante", "coroa", "canal", "protese")
ESTADOS_FACE = ("carie", "restaurado", "restaurar")
FACES = ("V", "L", "M", "D", "O")


class DenteIn(BaseModel):
    situacao: str = "higido"
    faces: dict[str, str] = Field(default_factory=dict)
    observacao: str | None = Field(default=None, max_length=500)

    @field_validator("situacao")
    @classmethod
    def _sit(cls, v: str) -> str:
        if v not in SITUACOES_DENTE:
            raise ValueError("Situação do dente inválida.")
        return v

    @field_validator("faces")
    @classmethod
    def _faces(cls, v: dict[str, str]) -> dict[str, str]:
        for f, e in v.items():
            if f not in FACES or e not in ESTADOS_FACE:
                raise ValueError(f"Face ou estado inválido: {f}={e}")
        return v


class DenteOut(DenteIn):
    numero: int


# ---------- Periodontograma ----------
# Margem gengival (MG) medida da junção cemento-esmalte (JCE) até a margem: positiva = recessão (margem
# abaixo da JCE), negativa = margem acima da JCE (aumento gengival). Nível de inserção clínica (NIC) = PS + MG.

SITIOS = ("DV", "V", "MV", "DL", "L", "ML")
FACES_FURCA = ("V", "L", "M", "D")


class SitioPerio(BaseModel):
    ps: int | None = Field(default=None, ge=0, le=20)
    mg: int | None = Field(default=None, ge=-15, le=20)
    sangramento: bool = False
    supuracao: bool = False
    placa: bool = False


class DentePerio(BaseModel):
    ausente: bool = False
    implante: bool = False
    mobilidade: int | None = Field(default=None, ge=0, le=3)
    furca: dict[str, int] = Field(default_factory=dict)
    sitios: dict[str, SitioPerio] = Field(default_factory=dict)

    @field_validator("furca")
    @classmethod
    def _furca(cls, v: dict[str, int]) -> dict[str, int]:
        for f, g in v.items():
            if f not in FACES_FURCA or g not in (0, 1, 2, 3):
                raise ValueError(f"Furca inválida: {f}={g}")
        return v

    @field_validator("sitios")
    @classmethod
    def _sitios(cls, v: dict[str, SitioPerio]) -> dict[str, SitioPerio]:
        for s in v:
            if s not in SITIOS:
                raise ValueError(f"Sítio inválido: {s}")
        return v


class PeriodontogramaIn(BaseModel):
    data: date
    observacao: str | None = Field(default=None, max_length=2000)
    dentes: dict[int, DentePerio] = Field(default_factory=dict)

    @field_validator("dentes")
    @classmethod
    def _dentes(cls, v: dict[int, DentePerio]) -> dict[int, DentePerio]:
        for n in v:
            if n not in PERMANENTES:
                raise ValueError(f"Dente {n} não faz parte do periodontograma (dentição permanente, FDI).")
        return v


class PeriodontogramaNovo(BaseModel):
    data: date | None = None


class ResumoPerio(BaseModel):
    dentes_presentes: int
    sitios: int
    sangramento_pct: float
    placa_pct: float
    supuracao: int
    ps_media: float | None
    nic_medio: float | None
    ps_4_5: int
    ps_6_mais: int


class PeriodontogramaOut(PeriodontogramaIn):
    id: int
    autor: str
    resumo: ResumoPerio
    criado_em: Momento
    atualizado_em: Momento


class AnexoOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    nome: str
    descricao: str | None
    tipo: str
    tamanho: int
    criado_em: Momento


# ---------- Fase 3: financeiro (valores em centavos) ----------

FORMAS_PAGAMENTO = ("pix", "dinheiro", "debito", "credito", "boleto", "transferencia")


class ProcedimentoIn(BaseModel):
    nome: str = Field(min_length=2, max_length=120)
    valor: int = Field(ge=0, le=100_000_00)
    ativo: bool = True

    @field_validator("nome")
    @classmethod
    def _nome(cls, v: str) -> str:
        return " ".join(v.split())


class ProcedimentoOut(ProcedimentoIn):
    model_config = ConfigDict(from_attributes=True)
    id: int
    sugere: str | None


class ItemIn(BaseModel):
    descricao: str = Field(min_length=2, max_length=160)
    dente: int | None = None
    faces: str | None = None
    valor: int = Field(ge=0, le=100_000_00)
    quantidade: int = Field(default=1, ge=1, le=99)

    @field_validator("faces")
    @classmethod
    def _faces(cls, v: str | None) -> str | None:
        if not v:
            return None
        v = v.upper().replace(" ", "")
        if any(f not in FACES for f in v) or len(set(v)) != len(v):
            raise ValueError("Faces inválidas. Use V, L, M, D, O.")
        return "".join(f for f in FACES if f in v)

    @field_validator("dente")
    @classmethod
    def _dente(cls, v: int | None) -> int | None:
        if v is not None and v not in DENTES_VALIDOS:
            raise ValueError(f"Dente {v} não existe na numeração FDI.")
        return v


class ItemOut(ItemIn):
    model_config = ConfigDict(from_attributes=True)
    id: int
    feito: bool
    feito_em: Momento | None = None


class TratamentoIn(BaseModel):
    descricao: str = Field(min_length=2, max_length=160)
    dente: int | None = None
    faces: str | None = None

    _dente = field_validator("dente")(ItemIn._dente.__func__)
    _faces = field_validator("faces")(ItemIn._faces.__func__)


class TratamentoOut(BaseModel):
    id: int
    orcamento_id: int | None
    descricao: str
    dente: int | None
    faces: str | None
    dentista: str
    feito: bool
    feito_em: Momento | None
    criado_em: Momento
    evolucao_id: int | None = None  # ao finalizar: a anotação criada na evolução (para colher a assinatura)


class OrcamentoIn(BaseModel):
    itens: list[ItemIn] = Field(min_length=1, max_length=60)
    desconto: int = Field(default=0, ge=0)
    observacoes: str | None = Field(default=None, max_length=2000)


class Aprovacao(BaseModel):
    parcelas: int = Field(ge=1, le=24)
    primeiro_vencimento: date
    entrada_paga: bool = False
    forma_entrada: str | None = None

    @field_validator("forma_entrada")
    @classmethod
    def _forma(cls, v: str | None) -> str | None:
        if v is not None and v not in FORMAS_PAGAMENTO:
            raise ValueError("Forma de pagamento inválida.")
        return v


class ParcelaOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    orcamento_id: int
    paciente_id: int
    numero: int
    vencimento: date
    valor: int
    pago_em: date | None
    forma: str | None
    cancelada: bool


class OrcamentoOut(BaseModel):
    id: int
    origem_id: int | None = None
    paciente_id: int
    status: str
    itens: list[ItemOut]
    subtotal: int
    desconto: int
    total: int
    pago: int
    observacoes: str | None
    autor: str
    criado_em: Momento
    aprovado_em: Momento | None
    parcelas: list[ParcelaOut]


class Pagamento(BaseModel):
    forma: str
    pago_em: date

    @field_validator("forma")
    @classmethod
    def _forma(cls, v: str) -> str:
        if v not in FORMAS_PAGAMENTO:
            raise ValueError("Forma de pagamento inválida.")
        return v

    @field_validator("pago_em")
    @classmethod
    def _data(cls, v: date) -> date:
        if v > date.today():
            raise ValueError("A data do pagamento não pode estar no futuro.")
        return v


class Estorno(BaseModel):
    motivo: str = Field(min_length=3, max_length=300)


class ContaReceber(ParcelaOut):
    paciente_nome: str
    paciente_telefone: str | None
    total_parcelas: int


class ResumoFinanceiro(BaseModel):
    recebido_periodo: int
    a_receber: int
    atrasado: int
    por_forma: dict[str, int]
    contas: list[ContaReceber]
