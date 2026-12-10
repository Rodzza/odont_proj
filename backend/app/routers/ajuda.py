"""Ajuda: tour de boas-vindas e o resumo "o que o DentFlow fez por você este mês".

- GET  /ajuda        se o usuário já viu o tour
- POST /ajuda/tour   marca o tour como visto (concluído ou pulado)
- GET  /ajuda/valor  números do mês do consultório, para mostrar o valor entregue
"""
from datetime import date, datetime, time, timezone
from zoneinfo import ZoneInfo

from fastapi import APIRouter, Depends
from pydantic import BaseModel
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from ..db import get_db
from ..deps import usuario_atual
from ..models import Clinica, Consulta, Orcamento, Paciente, Parcela, StatusConsulta, TourVisto, Usuario

router = APIRouter(prefix="/ajuda", tags=["ajuda"])

# Estimativa de tempo poupado, em minutos, por tarefa feita no DentFlow em vez de papel,
# caderno de agenda e planilha. Conservadora e mostrada na tela junto com o número.
MIN_POR_CONSULTA = 4  # marcar, achar o telefone e confirmar
MIN_POR_PAGAMENTO = 3  # anotar o recebimento e conferir quem deve
MIN_POR_ORCAMENTO = 5  # montar e somar o orçamento


class AjudaOut(BaseModel):
    tour_visto: bool


class ValorOut(BaseModel):
    mes: str  # AAAA-MM
    consultas: int
    confirmadas: int  # confirmadas ou já atendidas
    faltas: int
    pacientes_novos: int
    recebido: int  # centavos
    pagamentos: int
    orcamentos_aprovados: int
    valor_aprovado: int  # centavos
    minutos_poupados: int


@router.get("", response_model=AjudaOut)
def estado(u: Usuario = Depends(usuario_atual), db: Session = Depends(get_db)):
    return AjudaOut(tour_visto=db.get(TourVisto, u.id) is not None)


@router.post("/tour", response_model=AjudaOut)
def tour_visto(u: Usuario = Depends(usuario_atual), db: Session = Depends(get_db)):
    if db.get(TourVisto, u.id) is None:
        db.add(TourVisto(usuario_id=u.id))
        db.commit()
    return AjudaOut(tour_visto=True)


@router.get("/valor", response_model=ValorOut)
def valor_do_mes(u: Usuario = Depends(usuario_atual), db: Session = Depends(get_db)):
    clinica = db.get(Clinica, u.clinica_id)
    fuso = ZoneInfo(clinica.fuso if clinica and clinica.fuso else "America/Belem")
    hoje = datetime.now(fuso).date()
    ini = hoje.replace(day=1)
    fim = date(ini.year + (ini.month == 12), ini.month % 12 + 1, 1)
    # Consulta guarda horário de parede (sem fuso); o resto guarda UTC.
    ini_dt, fim_dt = datetime.combine(ini, time()), datetime.combine(fim, time())
    ini_utc = ini_dt.replace(tzinfo=fuso).astimezone(timezone.utc)
    fim_utc = fim_dt.replace(tzinfo=fuso).astimezone(timezone.utc)
    cli = u.clinica_id

    por_status = dict(
        db.execute(
            select(Consulta.status, func.count())
            .where(Consulta.clinica_id == cli, Consulta.inicio >= ini_dt, Consulta.inicio < fim_dt)
            .group_by(Consulta.status)
        ).all()
    )
    conta = lambda *s: sum(por_status.get(x, 0) for x in s)  # noqa: E731
    consultas = conta(*StatusConsulta) - conta(StatusConsulta.cancelada)

    novos = db.scalar(
        select(func.count()).select_from(Paciente)
        .where(Paciente.clinica_id == cli, Paciente.criado_em >= ini_utc, Paciente.criado_em < fim_utc)
    ) or 0
    recebido, pagamentos = db.execute(
        select(func.coalesce(func.sum(Parcela.valor), 0), func.count())
        .where(Parcela.clinica_id == cli, Parcela.pago_em >= ini, Parcela.pago_em < fim)
    ).one()
    aprovados = list(db.scalars(
        select(Orcamento).where(
            Orcamento.clinica_id == cli, Orcamento.aprovado_em >= ini_utc, Orcamento.aprovado_em < fim_utc,
            Orcamento.status == "aprovado",
        )
    ))
    valor_aprovado = sum(sum(i.valor * i.quantidade for i in o.itens) - (o.desconto or 0) for o in aprovados)

    return ValorOut(
        mes=ini.strftime("%Y-%m"),
        consultas=consultas,
        confirmadas=conta(StatusConsulta.confirmada, StatusConsulta.atendida),
        faltas=conta(StatusConsulta.faltou),
        pacientes_novos=novos,
        recebido=int(recebido),
        pagamentos=int(pagamentos),
        orcamentos_aprovados=len(aprovados),
        valor_aprovado=max(valor_aprovado, 0),
        minutos_poupados=consultas * MIN_POR_CONSULTA + int(pagamentos) * MIN_POR_PAGAMENTO + len(aprovados) * MIN_POR_ORCAMENTO,
    )
