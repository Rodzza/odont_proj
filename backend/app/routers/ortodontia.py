"""Ortodontia (módulo pago, em stand-by).

Toda rota exige o módulo "orto" ligado para a clínica (sem ele, 404: para os testadores a aba
simplesmente não existe) E o plano Clínica/Fundador (recurso "ortodontia"; sem ele, 403).
É prontuário clínico: só o perfil dentista (main.py inclui com exige_dentista).
"""
from datetime import date, datetime
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Request, status
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..db import get_db
from ..deps import auditar, usuario_atual
from ..models import Usuario
from ..models_especialidades import ManutencaoOrto, TratamentoOrto, exige_modulo, modulos_da_clinica
from .pacientes import _do_consultorio

router = APIRouter(tags=["ortodontia"])  # prontuário de orto: main.py inclui com exige_dentista
router_modulos = APIRouter(tags=["ortodontia"])  # /modulos: qualquer perfil (decide as abas)
orto = exige_modulo("orto")  # gravar: módulo + plano Clínica
orto_ler = exige_modulo("orto", leitura=True)  # ler: só o módulo

Aparelho = Literal["fixo_metalico", "fixo_estetico", "autoligado", "alinhador", "movel"]
StatusOrto = Literal["planejado", "ativo", "contencao", "concluido", "abandonado"]


# ---------- Schemas ----------


class TratamentoIn(BaseModel):
    classe_angle: Literal["I", "II-1", "II-2", "III"] | None = None
    queixa: str | None = Field(None, max_length=2000)
    diagnostico: str | None = Field(None, max_length=4000)
    plano: str | None = Field(None, max_length=4000)
    aparelho: Aparelho
    arcadas: Literal["superior", "inferior", "ambas"] = "ambas"
    instalado_em: date | None = None
    previsao_meses: int | None = Field(None, ge=1, le=120)
    status: StatusOrto = "planejado"
    removido_em: date | None = None
    contencao: str | None = Field(None, max_length=60)
    mensalidade: int = Field(0, ge=0, le=10_000_000)  # centavos (até R$ 100 mil; acima disso é erro de digitação)
    dia_vencimento: int | None = Field(None, ge=1, le=28)


class ManutencaoIn(BaseModel):
    data: date | None = None
    fio_superior: str | None = Field(None, max_length=40)
    fio_inferior: str | None = Field(None, max_length=40)
    elasticos: str | None = Field(None, max_length=80)
    procedimentos: str | None = Field(None, max_length=4000)
    braquetes_soltos: str | None = Field(None, max_length=80)
    higiene: Literal["boa", "regular", "ruim"] | None = None
    proximo_retorno: date | None = None
    observacao: str | None = Field(None, max_length=4000)
    retifica_id: int | None = None


class ManutencaoOut(ManutencaoIn):
    id: int
    data: date
    autor: str
    retificada_por: int | None = None
    criado_em: datetime


class TratamentoOut(TratamentoIn):
    id: int
    paciente_id: int
    dentista: str
    meses_em_tratamento: int | None
    ultima_manutencao: date | None
    proximo_retorno: date | None
    atrasado: bool  # passou do retorno sem nova manutenção
    manutencoes: list[ManutencaoOut]
    criado_em: datetime


# ---------- Helpers ----------


def _autores(db: Session, u: Usuario) -> dict[int, str]:
    return {x.id: x.nome for x in db.scalars(select(Usuario).where(Usuario.clinica_id == u.clinica_id))}


def _tratamento(db: Session, u: Usuario, tid: int) -> TratamentoOrto:
    t = db.get(TratamentoOrto, tid)
    if not t or t.clinica_id != u.clinica_id or t.arquivado:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Tratamento ortodôntico não encontrado.")
    return t


def _meses(inicio: date | None, fim: date) -> int | None:
    if not inicio:
        return None
    return max(0, (fim.year - inicio.year) * 12 + fim.month - inicio.month - (fim.day < inicio.day))


def _out(t: TratamentoOrto, autores: dict[int, str], hoje: date | None = None) -> TratamentoOut:
    hoje = hoje or date.today()
    retificadas = {m.retifica_id: m.id for m in t.manutencoes if m.retifica_id}
    mans = [
        ManutencaoOut(
            id=m.id, data=m.data, fio_superior=m.fio_superior, fio_inferior=m.fio_inferior, elasticos=m.elasticos,
            procedimentos=m.procedimentos, braquetes_soltos=m.braquetes_soltos, higiene=m.higiene,
            proximo_retorno=m.proximo_retorno, observacao=m.observacao, retifica_id=m.retifica_id,
            retificada_por=retificadas.get(m.id), autor=autores.get(m.usuario_id, "?"), criado_em=m.criado_em,
        )
        for m in sorted(t.manutencoes, key=lambda m: (m.data, m.id), reverse=True)
    ]
    validas = [m for m in mans if not m.retificada_por]
    ultima = validas[0] if validas else None
    retorno = ultima.proximo_retorno if ultima else None
    dados = {k: getattr(t, k) for k in TratamentoIn.model_fields}
    return TratamentoOut(
        **dados, id=t.id, paciente_id=t.paciente_id, dentista=autores.get(t.dentista_id, "?"),
        meses_em_tratamento=_meses(t.instalado_em, t.removido_em or hoje),
        ultima_manutencao=ultima.data if ultima else None, proximo_retorno=retorno,
        atrasado=bool(retorno and retorno < hoje and t.status == "ativo"),
        manutencoes=mans, criado_em=t.criado_em,
    )


# ---------- Rotas ----------


@router_modulos.get("/modulos", response_model=list[str])
def modulos(u: Usuario = Depends(usuario_atual), db: Session = Depends(get_db)):
    """O frontend usa para decidir quais abas de especialidade mostrar."""
    return sorted(modulos_da_clinica(db, u.clinica_id))


@router.get("/pacientes/{paciente_id}/orto", response_model=list[TratamentoOut])
def listar(paciente_id: int, request: Request, u: Usuario = Depends(orto_ler), db: Session = Depends(get_db)):
    _do_consultorio(db, u, paciente_id)
    itens = db.scalars(
        select(TratamentoOrto)
        .where(TratamentoOrto.paciente_id == paciente_id, TratamentoOrto.arquivado.is_(False))
        .order_by(TratamentoOrto.id.desc())
    )
    autores = _autores(db, u)
    out = [_out(t, autores) for t in itens]
    auditar(db, u, "ver", "orto_tratamento", paciente_id, request)
    db.commit()
    return out


@router.post("/pacientes/{paciente_id}/orto", response_model=TratamentoOut, status_code=status.HTTP_201_CREATED)
def criar(paciente_id: int, dados: TratamentoIn, request: Request, u: Usuario = Depends(orto), db: Session = Depends(get_db)):
    _do_consultorio(db, u, paciente_id)
    t = TratamentoOrto(clinica_id=u.clinica_id, paciente_id=paciente_id, dentista_id=u.id, **dados.model_dump())
    db.add(t)
    db.flush()
    auditar(db, u, "criar", "orto_tratamento", t.id, request)
    db.commit()
    db.refresh(t)
    return _out(t, _autores(db, u))


@router.put("/orto/{tratamento_id}", response_model=TratamentoOut)
def salvar(tratamento_id: int, dados: TratamentoIn, request: Request, u: Usuario = Depends(orto), db: Session = Depends(get_db)):
    t = _tratamento(db, u, tratamento_id)
    if dados.status in ("contencao", "concluido") and not (dados.removido_em or ("removido_em" not in dados.model_fields_set and t.removido_em)):
        raise HTTPException(422, "Informe a data de remoção do aparelho.")
    # Só o que veio no corpo: campo omitido não apaga diagnóstico, queixa, data de instalação etc.
    for k, v in dados.model_dump(exclude_unset=True).items():
        setattr(t, k, v)
    auditar(db, u, "editar", "orto_tratamento", t.id, request)
    db.commit()
    db.refresh(t)
    return _out(t, _autores(db, u))


@router.post("/orto/{tratamento_id}/arquivar", status_code=status.HTTP_204_NO_CONTENT)
def arquivar(tratamento_id: int, request: Request, u: Usuario = Depends(orto), db: Session = Depends(get_db)):
    t = _tratamento(db, u, tratamento_id)
    t.arquivado = True
    auditar(db, u, "arquivar", "orto_tratamento", t.id, request)
    db.commit()


@router.post("/orto/{tratamento_id}/manutencoes", response_model=TratamentoOut, status_code=status.HTTP_201_CREATED)
def nova_manutencao(tratamento_id: int, dados: ManutencaoIn, request: Request, u: Usuario = Depends(orto), db: Session = Depends(get_db)):
    """Manutenção não se edita nem se apaga: errou, registra uma retificação."""
    t = _tratamento(db, u, tratamento_id)
    if dados.retifica_id is not None:
        orig = db.get(ManutencaoOrto, dados.retifica_id)
        if not orig or orig.tratamento_id != t.id:
            raise HTTPException(status.HTTP_404_NOT_FOUND, "Manutenção a corrigir não encontrada.")
    m = ManutencaoOrto(clinica_id=u.clinica_id, tratamento_id=t.id, usuario_id=u.id, **{**dados.model_dump(), "data": dados.data or date.today()})
    db.add(m)
    if t.status == "planejado":  # primeira manutenção = aparelho instalado
        t.status = "ativo"
        t.instalado_em = t.instalado_em or m.data
    db.flush()
    auditar(db, u, "criar", "orto_manutencao", m.id, request)
    db.commit()
    db.refresh(t)
    return _out(t, _autores(db, u))
