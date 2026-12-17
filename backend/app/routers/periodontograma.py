"""Periodontograma: exames periodontais datados, por paciente, com resumo (sangramento, placa, bolsas)."""
import json
from datetime import date

from fastapi import APIRouter, Depends, HTTPException, Request, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..db import get_db
from ..deps import auditar, usuario_atual
from ..models import Dente, Periodontograma, Usuario
from ..schemas import PERMANENTES, SITIOS, DentePerio, PeriodontogramaIn, PeriodontogramaNovo, PeriodontogramaOut, ResumoPerio
from .pacientes import _do_consultorio

router = APIRouter(tags=["periodontograma"])


def resumo(dentes: dict[int, DentePerio]) -> ResumoPerio:
    """Índices do exame. Sangramento e placa sobre todos os sítios dos dentes presentes (6 por dente)."""
    presentes = [n for n in PERMANENTES if not (dentes.get(n) and dentes[n].ausente)]
    sangra = placa = supura = ps_4_5 = ps_6 = 0
    ps_vals: list[int] = []
    nic_vals: list[int] = []
    for n in presentes:
        d = dentes.get(n)
        if not d:
            continue
        for s in d.sitios.values():
            sangra += s.sangramento
            placa += s.placa
            supura += s.supuracao
            if s.ps is not None:
                ps_vals.append(s.ps)
                ps_4_5 += 4 <= s.ps <= 5
                ps_6 += s.ps >= 6
                nic_vals.append(s.ps + (s.mg or 0))
    total = len(presentes) * len(SITIOS)
    pct = lambda x: round(100 * x / total, 1) if total else 0.0  # noqa: E731
    media = lambda v: round(sum(v) / len(v), 1) if v else None  # noqa: E731
    return ResumoPerio(
        dentes_presentes=len(presentes), sitios=total, sangramento_pct=pct(sangra), placa_pct=pct(placa), supuracao=supura,
        ps_media=media(ps_vals), nic_medio=media(nic_vals), ps_4_5=ps_4_5, ps_6_mais=ps_6,
    )


def _dados(p: Periodontograma) -> PeriodontogramaIn:
    return PeriodontogramaIn(data=p.data, observacao=p.observacao, dentes=json.loads(p.dentes))


def _out(p: Periodontograma, autores: dict[int, str]) -> PeriodontogramaOut:
    d = _dados(p)
    return PeriodontogramaOut(
        **d.model_dump(), id=p.id, autor=autores.get(p.usuario_id, "?"), resumo=resumo(d.dentes), criado_em=p.criado_em, atualizado_em=p.atualizado_em,
    )


def _autores(db: Session, u: Usuario) -> dict[int, str]:
    return {x.id: x.nome for x in db.scalars(select(Usuario).where(Usuario.clinica_id == u.clinica_id))}


def _exame(db: Session, u: Usuario, exame_id: int) -> Periodontograma:
    p = db.get(Periodontograma, exame_id)
    if not p or p.clinica_id != u.clinica_id or p.arquivado:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Exame periodontal não encontrado.")
    return p


def _json(dentes: dict[int, DentePerio]) -> str:
    """Guarda só o que foi preenchido, para o JSON não crescer com dente e sítio vazios."""
    limpo = {}
    for n, d in sorted(dentes.items()):
        j = d.model_dump(exclude_defaults=True)
        sitios = {k: v for k, v in j.pop("sitios", {}).items() if v}
        if sitios:
            j["sitios"] = sitios
        if j:
            limpo[str(n)] = j
    return json.dumps(limpo, separators=(",", ":"))


@router.get("/pacientes/{paciente_id}/periodontogramas", response_model=list[PeriodontogramaOut])
def listar(paciente_id: int, request: Request, u: Usuario = Depends(usuario_atual), db: Session = Depends(get_db)):
    _do_consultorio(db, u, paciente_id)
    itens = db.scalars(
        select(Periodontograma)
        .where(Periodontograma.paciente_id == paciente_id, Periodontograma.arquivado.is_(False))
        .order_by(Periodontograma.data.desc(), Periodontograma.id.desc())
    )
    autores = _autores(db, u)
    out = [_out(p, autores) for p in itens]
    auditar(db, u, "ver", "periodontograma", paciente_id, request)
    db.commit()
    return out


@router.post("/pacientes/{paciente_id}/periodontogramas", response_model=PeriodontogramaOut, status_code=status.HTTP_201_CREATED)
def criar(paciente_id: int, dados: PeriodontogramaNovo, request: Request, u: Usuario = Depends(usuario_atual), db: Session = Depends(get_db)):
    """Novo exame já com os dentes ausentes e implantes marcados no odontograma."""
    _do_consultorio(db, u, paciente_id)
    dentes: dict[int, DentePerio] = {}
    for d in db.scalars(select(Dente).where(Dente.paciente_id == paciente_id, Dente.situacao.in_(("ausente", "implante")))):
        if d.numero in PERMANENTES:
            dentes[d.numero] = DentePerio(ausente=d.situacao == "ausente", implante=d.situacao == "implante")
    p = Periodontograma(clinica_id=u.clinica_id, paciente_id=paciente_id, usuario_id=u.id, data=dados.data or date.today(), dentes=_json(dentes))
    db.add(p)
    db.flush()
    auditar(db, u, "criar", "periodontograma", p.id, request)
    db.commit()
    db.refresh(p)
    return _out(p, {u.id: u.nome})


@router.get("/periodontogramas/{exame_id}", response_model=PeriodontogramaOut)
def ver(exame_id: int, request: Request, u: Usuario = Depends(usuario_atual), db: Session = Depends(get_db)):
    p = _exame(db, u, exame_id)
    out = _out(p, _autores(db, u))
    auditar(db, u, "ver", "periodontograma", p.id, request)
    db.commit()
    return out


@router.put("/periodontogramas/{exame_id}", response_model=PeriodontogramaOut)
def salvar(exame_id: int, dados: PeriodontogramaIn, request: Request, u: Usuario = Depends(usuario_atual), db: Session = Depends(get_db)):
    p = _exame(db, u, exame_id)
    for d in dados.dentes.values():
        if d.ausente:  # dente que não existe não tem medida
            d.implante, d.mobilidade, d.furca, d.sitios = False, None, {}, {}
    p.data, p.observacao, p.dentes = dados.data, (dados.observacao or "").strip() or None, _json(dados.dentes)
    auditar(db, u, "editar", "periodontograma", p.id, request)
    db.commit()
    db.refresh(p)
    return _out(p, _autores(db, u))


@router.post("/periodontogramas/{exame_id}/arquivar", status_code=status.HTTP_204_NO_CONTENT)
def arquivar(exame_id: int, request: Request, u: Usuario = Depends(usuario_atual), db: Session = Depends(get_db)):
    """Tira da lista, mas o exame continua guardado (faz parte do prontuário)."""
    p = _exame(db, u, exame_id)
    p.arquivado = True
    auditar(db, u, "arquivar", "periodontograma", p.id, request)
    db.commit()
