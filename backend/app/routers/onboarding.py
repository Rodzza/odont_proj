"""Onboarding guiado por objetivo: as respostas ficam no perfil do consultório (uma vez por clínica,
não por usuário) e personalizam a tela Início depois.

- GET  /onboarding          respostas salvas, tela onde parou, teste e configuração
- PUT  /onboarding          salva a cada resposta (respostas, tela atual, equipe, passos de configuração)
- POST /onboarding/teste    começa o teste grátis (uma vez por consultório)
- POST /onboarding/vitoria  registra a primeira vitória (exige uma consulta confirmada de verdade)

O teste grátis não passa pela Stripe: hoje consultório sem assinatura é Fundador (tudo liberado),
então o teste só marca a data de início e de fim, para medir e para mostrar na tela.
"""
import json
import re
from datetime import datetime, timedelta, timezone
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..db import get_db
from ..deps import usuario_atual
from ..models import Consulta, PerfilClinica, StatusConsulta, Usuario

router = APIRouter(prefix="/onboarding", tags=["onboarding"])

TESTE_DIAS = 14

Papel = Literal["dono", "dentista", "gerente", "outro"]
Objetivo = Literal["agenda", "faltas", "retorno", "financeiro", "whatsapp"]
Evitar = Literal["perder_pacientes", "trabalhar_mais", "agenda_vazia", "retrabalho", "inadimplencia"]
Cadeiras = Literal["1", "2_3", "4_mais"]
Atendimentos = Literal["ate_20", "20_50", "50_100", "mais_100"]
ComoAgenda = Literal["whatsapp_papel", "planilha", "outro_sistema", "sistema_ruim"]
PassoConfig = Literal["agenda", "equipe", "lembretes"]
Etapa = Literal[
    "acolhimento", "papel", "objetivo", "detalhe", "evitar", "cadeiras", "atendimentos", "como_agenda",
    "resumo", "plano", "teste", "agenda", "equipe", "lembretes", "vitoria", "fim",
]

# A pergunta da tela 4 muda conforme o objetivo; só vale resposta da pergunta certa.
DETALHES: dict[str, tuple[str, ...]] = {
    "faltas": ("sem_avisar", "cancela_em_cima", "confirma_nao_vem", "nao_remarca"),
    "agenda": ("sem_lista_espera", "vagos_nao_oferecidos", "retorno_na_saida", "nao_sei_livres"),
    "retorno": ("ninguem_acompanha", "so_quando_procura", "liga_sem_tempo"),
    "financeiro": ("repasses", "inadimplencia", "faturamento", "planilhas"),
    "whatsapp": ("menos_1h", "1_3h", "mais_3h", "nao_sei"),
}
OBRIGATORIAS = ("papel", "objetivo", "detalhe", "evitar", "cadeiras", "atendimentos", "como_agenda")


class Respostas(BaseModel):
    model_config = ConfigDict(extra="forbid")
    papel: Papel | None = None
    objetivo: Objetivo | None = None
    detalhe: str | None = None
    evitar: list[Evitar] = Field(default_factory=list, max_length=2)
    cadeiras: Cadeiras | None = None
    atendimentos: Atendimentos | None = None
    como_agenda: ComoAgenda | None = None

    @field_validator("evitar")
    @classmethod
    def _sem_repetir(cls, v: list[str]) -> list[str]:
        if len(set(v)) != len(v):
            raise ValueError("Opção repetida.")
        return v

    @model_validator(mode="after")
    def _detalhe_do_objetivo(self):
        if self.detalhe is not None and (self.objetivo is None or self.detalhe not in DETALHES[self.objetivo]):
            raise ValueError("Resposta não combina com o objetivo escolhido.")
        return self

    def completas(self) -> bool:
        return all(getattr(self, k) for k in OBRIGATORIAS)


_EMAIL = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")


class Membro(BaseModel):
    model_config = ConfigDict(extra="forbid")
    nome: str = Field(min_length=1, max_length=120)
    funcao: Literal["dentista", "secretaria", "outro"]
    email: str | None = Field(default=None, max_length=254)

    @field_validator("nome")
    @classmethod
    def _nome(cls, v: str) -> str:
        v = " ".join(v.split())
        if not v:
            raise ValueError("Informe o nome.")
        return v

    @field_validator("email")
    @classmethod
    def _email(cls, v: str | None) -> str | None:
        if not v or not v.strip():
            return None
        v = v.strip().lower()
        if not _EMAIL.match(v):
            raise ValueError("E-mail inválido.")
        return v


class OnboardingIn(BaseModel):
    model_config = ConfigDict(extra="forbid")
    respostas: Respostas | None = None
    etapa: Etapa | None = None
    equipe: list[Membro] | None = Field(default=None, max_length=20)
    config_feita: list[PassoConfig] | None = None


class OnboardingOut(BaseModel):
    respostas: Respostas
    etapa: Etapa
    equipe: list[Membro]
    config_feita: list[PassoConfig]
    mostrar: bool  # abre o fluxo ao entrar (ainda não saiu dele)
    concluido: bool  # respondeu tudo e viu o plano personalizado
    teste_iniciado_em: datetime | None
    teste_ate: datetime | None
    primeira_vitoria_em: datetime | None


def _agora() -> datetime:
    return datetime.now(timezone.utc)


def _utc(d: datetime | None) -> datetime | None:
    """SQLite devolve sem fuso; tudo aqui é gravado em UTC."""
    return d.replace(tzinfo=timezone.utc) if d and d.tzinfo is None else d


def _saida(p: PerfilClinica | None) -> OnboardingOut:
    if p is None:
        return OnboardingOut(
            respostas=Respostas(), etapa="acolhimento", equipe=[], config_feita=[], mostrar=True, concluido=False,
            teste_iniciado_em=None, teste_ate=None, primeira_vitoria_em=None,
        )
    return OnboardingOut(
        respostas=Respostas.model_validate(json.loads(p.respostas or "{}")),
        etapa=p.etapa,
        equipe=[Membro.model_validate(m) for m in json.loads(p.equipe or "[]")],
        config_feita=[c for c in (p.config_feita or "").split(",") if c],
        mostrar=p.etapa != "fim",
        concluido=p.plano_visto_em is not None,
        teste_iniciado_em=_utc(p.teste_iniciado_em),
        teste_ate=_utc(p.teste_ate),
        primeira_vitoria_em=_utc(p.primeira_vitoria_em),
    )


def _perfil(db: Session, u: Usuario) -> PerfilClinica:
    p = db.get(PerfilClinica, u.clinica_id)
    if p is None:
        p = PerfilClinica(clinica_id=u.clinica_id, atualizado_por=u.id)
        db.add(p)
        db.flush()
    return p


@router.get("", response_model=OnboardingOut)
def ler(u: Usuario = Depends(usuario_atual), db: Session = Depends(get_db)):
    return _saida(db.get(PerfilClinica, u.clinica_id))


@router.put("", response_model=OnboardingOut)
def salvar(dados: OnboardingIn, u: Usuario = Depends(usuario_atual), db: Session = Depends(get_db)):
    p = _perfil(db, u)
    if dados.respostas is not None:
        p.respostas = dados.respostas.model_dump_json()
        p.objetivo = dados.respostas.objetivo
    if dados.equipe is not None:
        p.equipe = json.dumps([m.model_dump() for m in dados.equipe], ensure_ascii=False)
    if dados.config_feita is not None:
        feitos = [c for c in ("agenda", "equipe", "lembretes") if c in dados.config_feita]
        p.config_feita = ",".join(feitos)
        if len(feitos) == 3 and p.config_concluida_em is None:
            p.config_concluida_em = _agora()
    if dados.etapa is not None:
        p.etapa = dados.etapa
        resp = Respostas.model_validate(json.loads(p.respostas or "{}"))
        if dados.etapa == "plano" and p.plano_visto_em is None:
            if not resp.completas():
                raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "Responda todas as perguntas antes de ver o plano.")
            p.plano_visto_em = _agora()
    p.atualizado_por = u.id
    db.commit()
    return _saida(p)


@router.post("/teste", response_model=OnboardingOut)
def comecar_teste(u: Usuario = Depends(usuario_atual), db: Session = Depends(get_db)):
    p = _perfil(db, u)
    if p.plano_visto_em is None:
        raise HTTPException(status.HTTP_409_CONFLICT, "Veja o seu plano antes de começar o teste.")
    if p.teste_iniciado_em is None:  # um teste por consultório: clicar de novo não renova o prazo
        p.teste_iniciado_em = _agora()
        p.teste_ate = p.teste_iniciado_em + timedelta(days=TESTE_DIAS)
    if p.etapa in ("teste", "plano"):
        p.etapa = "agenda"
    p.atualizado_por = u.id
    db.commit()
    return _saida(p)


@router.post("/vitoria", response_model=OnboardingOut)
def primeira_vitoria(u: Usuario = Depends(usuario_atual), db: Session = Depends(get_db)):
    confirmada = db.scalar(
        select(Consulta.id).where(
            Consulta.clinica_id == u.clinica_id,
            Consulta.status.in_([StatusConsulta.confirmada, StatusConsulta.atendida]),
        ).limit(1)
    )
    if confirmada is None:
        raise HTTPException(status.HTTP_409_CONFLICT, "Ainda não há consulta confirmada.")
    p = _perfil(db, u)
    if p.primeira_vitoria_em is None:
        p.primeira_vitoria_em = _agora()
    p.atualizado_por = u.id
    db.commit()
    return _saida(p)
