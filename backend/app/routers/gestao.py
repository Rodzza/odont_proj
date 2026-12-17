"""Gestão do consultório: painel do mês, despesas, materiais e preço viável por procedimento.

Como a previsão do mês é feita:
- recebido: parcelas pagas no mês + consultas pagas no mês;
- a receber: parcelas que vencem no mês + consultas confirmadas ou atendidas ainda não pagas;
- consultas só agendadas (ainda não confirmadas) aparecem à parte, como "pode entrar";
- o valor de cada consulta é o que o dentista definiu nela; sem isso, o preço da tabela pelo nome do
  procedimento, a não ser que o paciente esteja com orçamento aprovado em andamento (aí já entra pelas parcelas).
"""
import math
import unicodedata
from datetime import date, datetime, time, timedelta

from fastapi import APIRouter, Depends, HTTPException, Query, Request, status
from pydantic import BaseModel, ConfigDict, Field, field_validator
from sqlalchemy import func, select
from sqlalchemy.orm import Session, joinedload

from ..db import get_db
from ..lgpd import exige_edicao_financeira
from ..planos import exige_recurso
from ..deps import auditar, usuario_atual
from ..models import Consulta, ItemOrcamento, Orcamento, Parcela, Procedimento, StatusConsulta, Usuario
from ..models_gestao import CATEGORIAS_DESPESA, ConsultaValor, Despesa, Material, MaterialProcedimento
from ..schemas import FORMAS_PAGAMENTO
from .financeiro import _procedimentos

router = APIRouter(tags=["gestao"])

# Recursos pagos (backend/app/planos.py): painel e despesas = Profissional; materiais = Profissional.
# Valor/recebimento da consulta é contas a receber, que todo plano tem.
PAINEL = exige_recurso("painel_financeiro")
MATERIAIS = exige_recurso("materiais")


def _gravar(recurso):
    """Gravar: o plano libera E o perfil pode alterar valores (secretária só com autorização do dentista)."""
    checa_plano = exige_recurso(recurso) if recurso else None

    def _checa(u: Usuario = Depends(exige_edicao_financeira), db: Session = Depends(get_db)) -> Usuario:
        if checa_plano:
            checa_plano(u, db)
        return u

    return _checa


PAINEL_GRAVAR = _gravar("painel_financeiro")
MATERIAIS_GRAVAR = _gravar("materiais")
VALOR_GRAVAR = _gravar(None)

MAX_VALOR = 1_000_000_00  # R$ 1 milhão


# ---------- Esquemas ----------


class DespesaIn(BaseModel):
    descricao: str = Field(min_length=2, max_length=160)
    categoria: str = "outros"
    valor: int = Field(gt=0, le=MAX_VALOR)
    data: date
    recorrente: bool = False

    @field_validator("descricao")
    @classmethod
    def _limpa(cls, v: str) -> str:
        return v.strip()

    @field_validator("categoria")
    @classmethod
    def _categoria(cls, v: str) -> str:
        if v not in CATEGORIAS_DESPESA:
            raise ValueError("Categoria inválida.")
        return v


class DespesaOut(DespesaIn):
    model_config = ConfigDict(from_attributes=True)
    id: int
    encerrada_em: date | None


class MaterialIn(BaseModel):
    nome: str = Field(min_length=2, max_length=120)
    unidade: str = Field(default="un", min_length=1, max_length=20)
    custo: int = Field(ge=0, le=MAX_VALOR)
    estoque: float = Field(default=0, ge=0, le=1_000_000)
    estoque_minimo: float = Field(default=0, ge=0, le=1_000_000)
    ativo: bool = True

    @field_validator("nome", "unidade")
    @classmethod
    def _limpa(cls, v: str) -> str:
        return v.strip()


class MaterialOut(MaterialIn):
    model_config = ConfigDict(from_attributes=True)
    id: int


class Compra(BaseModel):
    """Compra de material: soma no estoque e, se quiser, já lança a despesa."""

    quantidade: float = Field(gt=0, le=1_000_000)
    valor_total: int = Field(default=0, ge=0, le=MAX_VALOR)
    data: date
    lancar_despesa: bool = True


class FichaItem(BaseModel):
    material_id: int
    quantidade: float = Field(gt=0, le=10_000)


class FichaItemOut(FichaItem):
    nome: str
    unidade: str
    custo: int  # custo deste material no procedimento, em centavos


class ValorConsultaIn(BaseModel):
    procedimento_id: int | None = None
    valor: int = Field(ge=0, le=MAX_VALOR)


class ValorConsultaOut(BaseModel):
    consulta_id: int
    procedimento_id: int | None
    valor: int
    origem: str  # definido | tabela | orcamento | sem_preco
    pago_em: date | None
    forma: str | None


class RecebimentoConsulta(BaseModel):
    forma: str
    pago_em: date

    @field_validator("forma")
    @classmethod
    def _forma(cls, v: str) -> str:
        if v not in FORMAS_PAGAMENTO:
            raise ValueError("Forma de pagamento inválida.")
        return v


class ConsultaPainel(BaseModel):
    id: int
    inicio: datetime
    paciente_nome: str
    procedimento: str | None
    status: str
    valor: int
    origem: str
    custo_material: int
    pago_em: date | None


class MaterialComprar(BaseModel):
    material_id: int
    nome: str
    unidade: str
    estoque: float
    estoque_minimo: float
    consumo_previsto: float
    comprar: float
    custo_estimado: int


class PrecoViavel(BaseModel):
    procedimento_id: int
    nome: str
    valor: int
    custo_material: int
    custo_fixo: int
    minimo: int
    sugerido: int
    margem_atual: float | None  # % do preço que sobra depois de material e custo fixo
    tem_ficha: bool


class Painel(BaseModel):
    mes: str
    recebido: int
    recebido_parcelas: int
    recebido_consultas: int
    a_receber_parcelas: int
    a_receber_consultas: int
    previsao: int
    pode_entrar: int
    despesas: int
    despesas_fixas: int
    despesas_por_categoria: dict[str, int]
    saldo_previsto: int
    material_previsto: int
    atendimentos_base: int
    margem: int
    consultas: list[ConsultaPainel]
    comprar: list[MaterialComprar]
    precos: list[PrecoViavel]


# ---------- Utilidades ----------


def _mes(texto: str | None) -> date:
    if not texto:
        return date.today().replace(day=1)
    try:
        ano, mes = (int(x) for x in texto.split("-"))
        return date(ano, mes, 1)
    except ValueError as e:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "Mês inválido. Use AAAA-MM.") from e


def _proximo_mes(d: date) -> date:
    return date(d.year + d.month // 12, d.month % 12 + 1, 1)


def _normal(t: str) -> str:
    sem_acento = unicodedata.normalize("NFKD", t).encode("ascii", "ignore").decode()
    return " ".join(sem_acento.lower().split())


def casar_procedimento(texto: str | None, procs: list[Procedimento]) -> Procedimento | None:
    """Acha na tabela de preços o procedimento escrito na consulta ("Canal" -> "Tratamento de canal")."""
    if not texto:
        return None
    alvo = _normal(texto)
    if len(alvo) < 3:
        return None
    nomes = [(p, _normal(p.nome)) for p in procs if p.ativo]
    for p, n in nomes:
        if n == alvo:
            return p
    for p, n in nomes:
        if alvo in n or n in alvo:
            return p
    return None


def _ficha(db: Session, clinica_id: int) -> dict[int, list[tuple[Material, float]]]:
    """procedimento_id -> [(material, quantidade)]."""
    linhas = db.execute(
        select(MaterialProcedimento, Material)
        .join(Material, Material.id == MaterialProcedimento.material_id)
        .where(MaterialProcedimento.clinica_id == clinica_id)
    )
    out: dict[int, list[tuple[Material, float]]] = {}
    for mp, m in linhas:
        out.setdefault(mp.procedimento_id, []).append((m, mp.quantidade))
    return out


def _custo(itens: list[tuple[Material, float]]) -> int:
    return round(sum(m.custo * q for m, q in itens))


def _em_tratamento(db: Session, clinica_id: int) -> set[int]:
    """Pacientes com orçamento aprovado e item ainda por fazer: a consulta já está paga pelas parcelas."""
    q = (
        select(ItemOrcamento.paciente_id)
        .join(Orcamento, Orcamento.id == ItemOrcamento.orcamento_id)
        .where(Orcamento.clinica_id == clinica_id, Orcamento.status == "aprovado", ItemOrcamento.feito.is_(False))
    )
    return set(db.scalars(q))


def _valor_consulta(c: Consulta, cv: ConsultaValor | None, procs: list[Procedimento], em_tratamento: set[int]) -> tuple[Procedimento | None, int, str]:
    por_id = {p.id: p for p in procs}
    if cv:
        proc = por_id.get(cv.procedimento_id) if cv.procedimento_id else casar_procedimento(c.procedimento, procs)
        return proc, cv.valor, "definido"
    proc = casar_procedimento(c.procedimento, procs)
    if c.paciente_id in em_tratamento:
        return proc, 0, "orcamento"
    if proc and proc.valor:
        return proc, proc.valor, "tabela"
    return proc, 0, "sem_preco"


def despesas_do_mes(db: Session, clinica_id: int, ini: date) -> list[Despesa]:
    fim = _proximo_mes(ini)
    q = select(Despesa).where(
        Despesa.clinica_id == clinica_id,
        ((Despesa.recorrente.is_(False)) & (Despesa.data >= ini) & (Despesa.data < fim))
        | ((Despesa.recorrente.is_(True)) & (Despesa.data < fim) & (Despesa.encerrada_em.is_(None) | (Despesa.encerrada_em >= ini))),
    )
    return list(db.scalars(q.order_by(Despesa.recorrente.desc(), Despesa.data, Despesa.id)))


def _consulta(db: Session, u: Usuario, consulta_id: int) -> Consulta:
    c = db.get(Consulta, consulta_id)
    if not c or c.clinica_id != u.clinica_id:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Consulta não encontrada.")
    return c


# ---------- Despesas ----------


@router.get("/despesas", response_model=list[DespesaOut])
def listar_despesas(mes: str | None = None, u: Usuario = Depends(PAINEL), db: Session = Depends(get_db)):
    """Despesas que pesam no mês: as avulsas do mês e as recorrentes em vigor."""
    return despesas_do_mes(db, u.clinica_id, _mes(mes))


def _despesa(db: Session, u: Usuario, despesa_id: int) -> Despesa:
    d = db.get(Despesa, despesa_id)
    if not d or d.clinica_id != u.clinica_id:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Despesa não encontrada.")
    return d


@router.post("/despesas", response_model=DespesaOut, status_code=201)
def criar_despesa(dados: DespesaIn, request: Request, u: Usuario = Depends(PAINEL_GRAVAR), db: Session = Depends(get_db)):
    d = Despesa(clinica_id=u.clinica_id, **dados.model_dump())
    db.add(d)
    db.flush()
    auditar(db, u, "criar", "despesa", d.id, request)
    db.commit()
    db.refresh(d)
    return d


@router.put("/despesas/{despesa_id}", response_model=DespesaOut)
def editar_despesa(despesa_id: int, dados: DespesaIn, request: Request, u: Usuario = Depends(PAINEL_GRAVAR), db: Session = Depends(get_db)):
    d = _despesa(db, u, despesa_id)
    for k, v in dados.model_dump().items():
        setattr(d, k, v)
    auditar(db, u, "editar", "despesa", d.id, request)
    db.commit()
    db.refresh(d)
    return d


@router.post("/despesas/{despesa_id}/excluir", status_code=204)
def excluir_despesa(despesa_id: int, request: Request, mes: str | None = None, u: Usuario = Depends(PAINEL_GRAVAR), db: Session = Depends(get_db)):
    """Avulsa: apaga. Recorrente: para de contar a partir do mês informado (os meses anteriores ficam como estavam)."""
    d = _despesa(db, u, despesa_id)
    ini = _mes(mes)
    if d.recorrente and d.data < ini:
        # Só antecipa o fim: encerrar de novo num mês depois não traz de volta meses já encerrados.
        fim = ini - timedelta(days=1)
        d.encerrada_em = min(d.encerrada_em, fim) if d.encerrada_em else fim
        auditar(db, u, "encerrar", "despesa", d.id, request)
    else:
        auditar(db, u, "excluir", "despesa", d.id, request)
        db.delete(d)
    db.commit()


# ---------- Materiais ----------


def _material(db: Session, u: Usuario, material_id: int) -> Material:
    m = db.get(Material, material_id)
    if not m or m.clinica_id != u.clinica_id:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Material não encontrado.")
    return m


@router.get("/materiais", response_model=list[MaterialOut])
def listar_materiais(u: Usuario = Depends(MATERIAIS), db: Session = Depends(get_db)):
    return db.scalars(select(Material).where(Material.clinica_id == u.clinica_id).order_by(Material.ativo.desc(), Material.nome))


@router.post("/materiais", response_model=MaterialOut, status_code=201)
def criar_material(dados: MaterialIn, u: Usuario = Depends(MATERIAIS_GRAVAR), db: Session = Depends(get_db)):
    m = Material(clinica_id=u.clinica_id, **dados.model_dump())
    db.add(m)
    db.commit()
    db.refresh(m)
    return m


@router.put("/materiais/{material_id}", response_model=MaterialOut)
def editar_material(material_id: int, dados: MaterialIn, u: Usuario = Depends(MATERIAIS_GRAVAR), db: Session = Depends(get_db)):
    m = _material(db, u, material_id)
    for k, v in dados.model_dump().items():
        setattr(m, k, v)
    db.commit()
    db.refresh(m)
    return m


@router.post("/materiais/{material_id}/compra", response_model=MaterialOut)
def comprar_material(material_id: int, dados: Compra, request: Request, u: Usuario = Depends(MATERIAIS_GRAVAR), db: Session = Depends(get_db)):
    m = _material(db, u, material_id)
    m.estoque = round(m.estoque + dados.quantidade, 3)
    if dados.valor_total:
        m.custo = round(dados.valor_total / dados.quantidade)  # custo da última compra
        if dados.lancar_despesa:
            q = f"{dados.quantidade:g}".replace(".", ",")
            d = Despesa(clinica_id=u.clinica_id, descricao=f"Compra: {m.nome} ({q} {m.unidade})"[:160], categoria="material",
                        valor=dados.valor_total, data=dados.data)
            db.add(d)
            db.flush()
            auditar(db, u, "criar", "despesa", d.id, request)
    db.commit()
    db.refresh(m)
    return m


def _procedimento(db: Session, u: Usuario, proc_id: int) -> Procedimento:
    p = db.get(Procedimento, proc_id)
    if not p or p.clinica_id != u.clinica_id:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Procedimento não encontrado.")
    return p


def _ficha_out(db: Session, u: Usuario, proc_id: int) -> list[FichaItemOut]:
    itens = _ficha(db, u.clinica_id).get(proc_id, [])
    return [FichaItemOut(material_id=m.id, quantidade=q, nome=m.nome, unidade=m.unidade, custo=round(m.custo * q)) for m, q in sorted(itens, key=lambda x: x[0].nome)]


@router.get("/procedimentos/{proc_id}/materiais", response_model=list[FichaItemOut])
def ficha_tecnica(proc_id: int, u: Usuario = Depends(MATERIAIS), db: Session = Depends(get_db)):
    _procedimento(db, u, proc_id)
    return _ficha_out(db, u, proc_id)


@router.put("/procedimentos/{proc_id}/materiais", response_model=list[FichaItemOut])
def salvar_ficha(proc_id: int, itens: list[FichaItem], u: Usuario = Depends(MATERIAIS_GRAVAR), db: Session = Depends(get_db)):
    """Substitui a lista de materiais que o procedimento gasta."""
    _procedimento(db, u, proc_id)
    if len({i.material_id for i in itens}) != len(itens):
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "Material repetido na ficha.")
    for i in itens:
        _material(db, u, i.material_id)
    for antigo in db.scalars(select(MaterialProcedimento).where(MaterialProcedimento.procedimento_id == proc_id)):
        db.delete(antigo)
    db.flush()
    db.add_all(MaterialProcedimento(clinica_id=u.clinica_id, procedimento_id=proc_id, material_id=i.material_id, quantidade=i.quantidade) for i in itens)
    db.commit()
    return _ficha_out(db, u, proc_id)


# ---------- Valor da consulta ----------


def _valor_out(db: Session, u: Usuario, c: Consulta) -> ValorConsultaOut:
    cv = db.get(ConsultaValor, c.id)
    proc, valor, origem = _valor_consulta(c, cv, _procedimentos(db, u), _em_tratamento(db, u.clinica_id))
    return ValorConsultaOut(consulta_id=c.id, procedimento_id=proc.id if proc else None, valor=valor, origem=origem,
                            pago_em=cv.pago_em if cv else None, forma=cv.forma if cv else None)


@router.get("/consultas/{consulta_id}/valor", response_model=ValorConsultaOut)
def ver_valor(consulta_id: int, u: Usuario = Depends(usuario_atual), db: Session = Depends(get_db)):
    return _valor_out(db, u, _consulta(db, u, consulta_id))


@router.put("/consultas/{consulta_id}/valor", response_model=ValorConsultaOut)
def definir_valor(consulta_id: int, dados: ValorConsultaIn, request: Request, u: Usuario = Depends(VALOR_GRAVAR), db: Session = Depends(get_db)):
    c = _consulta(db, u, consulta_id)
    if dados.procedimento_id:
        _procedimento(db, u, dados.procedimento_id)
    cv = db.get(ConsultaValor, c.id)
    if cv and cv.pago_em and cv.valor != dados.valor:
        raise HTTPException(status.HTTP_409_CONFLICT, "Esta consulta já foi paga. Estorne o pagamento antes de mudar o valor.")
    if not cv:
        cv = ConsultaValor(consulta_id=c.id, clinica_id=u.clinica_id)
        db.add(cv)
    cv.procedimento_id, cv.valor = dados.procedimento_id, dados.valor
    auditar(db, u, "valor", "consulta", c.id, request)
    db.commit()
    return _valor_out(db, u, c)


@router.post("/consultas/{consulta_id}/valor/limpar", response_model=ValorConsultaOut)
def limpar_valor(consulta_id: int, request: Request, u: Usuario = Depends(VALOR_GRAVAR), db: Session = Depends(get_db)):
    """Volta a usar a tabela de preços (apaga o valor definido à mão). Consulta paga: estorne antes."""
    c = _consulta(db, u, consulta_id)
    cv = db.get(ConsultaValor, c.id)
    if cv and cv.pago_em:
        raise HTTPException(status.HTTP_409_CONFLICT, "Esta consulta já foi paga. Estorne o pagamento antes de mudar o valor.")
    if cv:
        db.delete(cv)
        auditar(db, u, "valor", "consulta", c.id, request)
        db.commit()
    return _valor_out(db, u, c)


@router.post("/consultas/{consulta_id}/receber", response_model=ValorConsultaOut)
def receber_consulta(consulta_id: int, dados: RecebimentoConsulta, request: Request, u: Usuario = Depends(VALOR_GRAVAR), db: Session = Depends(get_db)):
    c = _consulta(db, u, consulta_id)
    if c.status in (StatusConsulta.cancelada, StatusConsulta.faltou):
        raise HTTPException(status.HTTP_409_CONFLICT, "Consulta cancelada ou com falta não tem o que receber.")
    if dados.pago_em > date.today():
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "A data do pagamento não pode ser no futuro.")
    atual = _valor_out(db, u, c)
    if atual.pago_em:
        raise HTTPException(status.HTTP_409_CONFLICT, "Esta consulta já está paga.")
    if atual.valor <= 0:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "Defina o valor da consulta antes de receber.")
    cv = db.get(ConsultaValor, c.id)
    if not cv:
        cv = ConsultaValor(consulta_id=c.id, clinica_id=u.clinica_id, procedimento_id=atual.procedimento_id, valor=atual.valor)
        db.add(cv)
    cv.pago_em, cv.forma = dados.pago_em, dados.forma
    auditar(db, u, "receber", "consulta", c.id, request)
    db.commit()
    return _valor_out(db, u, c)


@router.post("/consultas/{consulta_id}/estornar", response_model=ValorConsultaOut)
def estornar_consulta(consulta_id: int, request: Request, u: Usuario = Depends(VALOR_GRAVAR), db: Session = Depends(get_db)):
    c = _consulta(db, u, consulta_id)
    cv = db.get(ConsultaValor, c.id)
    if not cv or not cv.pago_em:
        raise HTTPException(status.HTTP_409_CONFLICT, "Esta consulta não está paga.")
    cv.pago_em, cv.forma = None, None
    auditar(db, u, "estornar", "consulta", c.id, request)
    db.commit()
    return _valor_out(db, u, c)


# ---------- Painel do mês ----------

SEM_VALOR = (StatusConsulta.cancelada, StatusConsulta.faltou)


def _media_atendidas(db: Session, clinica_id: int, ini: date) -> int:
    """Média de consultas atendidas por mês nos 3 meses anteriores."""
    de = ini
    for _ in range(3):
        de = (de - timedelta(days=1)).replace(day=1)
    n = db.scalar(select(func.count(Consulta.id)).where(
        Consulta.clinica_id == clinica_id, Consulta.status == StatusConsulta.atendida,
        Consulta.inicio >= datetime.combine(de, time.min), Consulta.inicio < datetime.combine(ini, time.min),
    )) or 0
    return round(n / 3)


@router.get("/painel", response_model=Painel)
def painel(
    mes: str | None = None,
    margem: int = Query(30, ge=0, le=90, description="Margem desejada sobre o preço, em %"),
    atendimentos: int | None = Query(None, ge=1, le=10_000, description="Atendimentos por mês para dividir as despesas fixas"),
    u: Usuario = Depends(PAINEL),
    db: Session = Depends(get_db),
):
    ini = _mes(mes)
    fim = _proximo_mes(ini)
    hoje = date.today()
    cid = u.clinica_id

    # Parcelas
    pagas = db.scalars(select(Parcela).where(Parcela.clinica_id == cid, Parcela.pago_em >= ini, Parcela.pago_em < fim))
    recebido_parcelas = sum(p.valor for p in pagas)
    a_receber_parcelas = sum(db.scalars(select(Parcela.valor).where(
        Parcela.clinica_id == cid, Parcela.pago_em.is_(None), Parcela.cancelada.is_(False),
        Parcela.vencimento >= ini, Parcela.vencimento < fim,
    )))

    # Consultas do mês
    procs = _procedimentos(db, u)
    ficha = _ficha(db, cid)
    em_tratamento = _em_tratamento(db, cid)
    consultas = list(db.scalars(
        select(Consulta).options(joinedload(Consulta.paciente))
        .where(Consulta.clinica_id == cid, Consulta.inicio >= datetime.combine(ini, time.min), Consulta.inicio < datetime.combine(fim, time.min))
        .order_by(Consulta.inicio)
    ))
    valores = {cv.consulta_id: cv for cv in db.scalars(select(ConsultaValor).where(ConsultaValor.consulta_id.in_([c.id for c in consultas])))} if consultas else {}
    recebido_consultas = sum(cv.valor for cv in db.scalars(select(ConsultaValor).where(
        ConsultaValor.clinica_id == cid, ConsultaValor.pago_em >= ini, ConsultaValor.pago_em < fim)))

    a_receber_consultas = pode_entrar = material_previsto = 0
    consumo: dict[int, float] = {}
    linhas: list[ConsultaPainel] = []
    ativas = 0
    for c in consultas:
        if c.status in SEM_VALOR:
            continue
        ativas += 1
        cv = valores.get(c.id)
        proc, valor, origem = _valor_consulta(c, cv, procs, em_tratamento)
        itens = ficha.get(proc.id, []) if proc else []
        custo = _custo(itens)
        material_previsto += custo
        pago = cv.pago_em if cv else None
        if not pago:
            if c.status in (StatusConsulta.confirmada, StatusConsulta.atendida):
                a_receber_consultas += valor
            else:
                pode_entrar += valor
        if c.status != StatusConsulta.atendida and c.inicio.date() >= hoje:
            for m, q in itens:
                consumo[m.id] = consumo.get(m.id, 0) + q
        linhas.append(ConsultaPainel(id=c.id, inicio=c.inicio, paciente_nome=c.paciente.nome, procedimento=c.procedimento,
                                     status=c.status.value, valor=valor, origem=origem, custo_material=custo, pago_em=pago))

    # Despesas
    despesas = despesas_do_mes(db, cid, ini)
    por_categoria: dict[str, int] = {}
    for d in despesas:
        por_categoria[d.categoria] = por_categoria.get(d.categoria, 0) + d.valor
    total_despesas = sum(d.valor for d in despesas)
    fixas = sum(d.valor for d in despesas if d.recorrente)

    # Materiais a comprar: o que falta para os atendimentos marcados e para não ficar abaixo do mínimo
    comprar: list[MaterialComprar] = []
    for m in db.scalars(select(Material).where(Material.clinica_id == cid, Material.ativo.is_(True)).order_by(Material.nome)):
        precisa = consumo.get(m.id, 0)
        falta = round(precisa + m.estoque_minimo - m.estoque, 3)
        if falta > 0:
            qtd = math.ceil(falta)
            comprar.append(MaterialComprar(material_id=m.id, nome=m.nome, unidade=m.unidade, estoque=m.estoque, estoque_minimo=m.estoque_minimo,
                                           consumo_previsto=round(precisa, 3), comprar=qtd, custo_estimado=m.custo * qtd))

    # Preço viável: material + parte das despesas fixas por atendimento, com a margem desejada
    base = atendimentos or max(ativas, _media_atendidas(db, cid, ini), 1)
    fixo = round(fixas / base)
    precos: list[PrecoViavel] = []
    for p in procs:
        if not p.ativo:
            continue
        itens = ficha.get(p.id, [])
        mat = _custo(itens)
        minimo = mat + fixo
        sugerido = math.ceil(minimo / (1 - margem / 100) / 100) * 100  # arredonda para cima no real
        margem_atual = round((p.valor - minimo) / p.valor * 100, 1) if p.valor else None
        precos.append(PrecoViavel(procedimento_id=p.id, nome=p.nome, valor=p.valor, custo_material=mat, custo_fixo=fixo, minimo=minimo,
                                  sugerido=sugerido, margem_atual=margem_atual, tem_ficha=bool(itens)))

    recebido = recebido_parcelas + recebido_consultas
    previsao = recebido + a_receber_parcelas + a_receber_consultas
    return Painel(
        mes=f"{ini:%Y-%m}", recebido=recebido, recebido_parcelas=recebido_parcelas, recebido_consultas=recebido_consultas,
        a_receber_parcelas=a_receber_parcelas, a_receber_consultas=a_receber_consultas, previsao=previsao, pode_entrar=pode_entrar,
        despesas=total_despesas, despesas_fixas=fixas, despesas_por_categoria=por_categoria, saldo_previsto=previsao - total_despesas,
        material_previsto=material_previsto, atendimentos_base=base, margem=margem, consultas=linhas, comprar=comprar, precos=precos,
    )
