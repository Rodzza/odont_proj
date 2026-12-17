"""Rotas da verificação em duas etapas (ver app/dois_fatores.py).

Com login:
- GET  /auth/2fa                  está ligada? quantos códigos de recuperação sobram
- POST /auth/2fa/configurar       {senha} -> segredo + QR Code (ainda desligada)
- POST /auth/2fa/ativar           {codigo} -> liga, devolve os códigos de recuperação (uma vez) e uma
                                  sessão nova (as outras sessões abertas caem)
- POST /auth/2fa/novos-codigos    {codigo} -> troca os códigos de recuperação
- POST /auth/2fa/desativar        {senha, codigo} -> desliga
Sem login (segunda etapa do login):
- POST /auth/2fa/entrar           {desafio, codigo} -> sessão
"""
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, Request, status
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy.orm import Session

from .. import dois_fatores as f2
from ..config import settings
from ..db import get_db
from ..deps import auditar, invalidar_sessoes, usuario_atual, versao_sessao
from ..lgpd import papel_de
from ..models import Clinica, Usuario
from ..schemas import TokenOut
from ..security import confere_senha, criar_token, ip_cliente, limite_login

router = APIRouter(prefix="/auth/2fa", tags=["auth"])


class SenhaIn(BaseModel):
    model_config = ConfigDict(extra="forbid")
    senha: str = Field(min_length=1, max_length=200)


class CodigoIn(BaseModel):
    model_config = ConfigDict(extra="forbid")
    codigo: str = Field(min_length=6, max_length=20)


class DesativarIn(SenhaIn):
    codigo: str = Field(min_length=6, max_length=20)


class EntrarIn(BaseModel):
    model_config = ConfigDict(extra="forbid")
    desafio: str = Field(min_length=10, max_length=2000)
    codigo: str = Field(min_length=6, max_length=20)


class SituacaoOut(BaseModel):
    ativo: bool
    codigos_restantes: int = 0


class ConfigurarOut(BaseModel):
    segredo: str
    uri: str
    qr: str  # data:image/svg+xml...


class AtivarOut(BaseModel):
    codigos: list[str]
    sessao: TokenOut


class CodigosOut(BaseModel):
    codigos: list[str]


_ERRO_CODIGO = "Código incorreto ou já usado. Confira o aplicativo e tente de novo."


def _sessao(db: Session, u: Usuario) -> TokenOut:
    clinica = db.get(Clinica, u.clinica_id)
    return TokenOut(token=criar_token(u.id, u.clinica_id, versao_sessao(db, u.id)), nome=u.nome,
                    clinica=clinica.nome if clinica else "", papel=papel_de(db, u))


def _freio(chave: str) -> None:
    if f2.limite_2fa.estourou(chave):
        raise HTTPException(status.HTTP_429_TOO_MANY_REQUESTS, "Muitas tentativas. Espere 15 minutos e tente de novo.")


def _confere_codigo(db: Session, reg: f2.DoisFatores, codigo: str, chave: str) -> None:
    _freio(chave)
    if not f2.confere(reg, codigo):
        f2.limite_2fa.marca(chave)
        raise HTTPException(status.HTTP_400_BAD_REQUEST, _ERRO_CODIGO)


def _confere_senha(dados_senha: str, u: Usuario) -> None:
    _freio(f"senha:{u.id}")
    if not confere_senha(dados_senha, u.senha_hash):
        f2.limite_2fa.marca(f"senha:{u.id}")
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Senha incorreta.")


@router.get("", response_model=SituacaoOut)
def situacao(u: Usuario = Depends(usuario_atual), db: Session = Depends(get_db)):
    reg = f2.ligado(db, u.id)
    return SituacaoOut(ativo=bool(reg), codigos_restantes=f2.restantes(reg) if reg else 0)


@router.post("/configurar", response_model=ConfigurarOut)
def configurar(dados: SenhaIn, u: Usuario = Depends(usuario_atual), db: Session = Depends(get_db)):
    _confere_senha(dados.senha, u)
    reg = db.get(f2.DoisFatores, u.id)
    if reg and reg.ativo:
        raise HTTPException(status.HTTP_409_CONFLICT, "A verificação em duas etapas já está ligada.")
    if not reg:
        reg = f2.DoisFatores(usuario_id=u.id, clinica_id=u.clinica_id)
        db.add(reg)
    reg.segredo, reg.ultimo_passo, reg.recuperacao = f2.novo_segredo(), 0, "[]"
    db.commit()
    link = f2.uri(reg.segredo, u.email)
    return ConfigurarOut(segredo=reg.segredo, uri=link, qr=f2.qr_svg(link))


@router.post("/ativar", response_model=AtivarOut)
def ativar(dados: CodigoIn, request: Request, u: Usuario = Depends(usuario_atual), db: Session = Depends(get_db)):
    reg = db.get(f2.DoisFatores, u.id)
    if not reg or reg.ativo:
        raise HTTPException(status.HTTP_409_CONFLICT, "Comece pela leitura do QR Code.")
    chave = f"ativar:{u.id}"
    _freio(chave)
    if not f2.confere_totp(reg, dados.codigo):
        f2.limite_2fa.marca(chave)
        raise HTTPException(status.HTTP_400_BAD_REQUEST, _ERRO_CODIGO)
    reg.ativo, reg.ativado_em = True, datetime.now(timezone.utc)
    codigos = f2.gerar_recuperacao(reg)
    # Quem já estava logado em outro lugar (inclusive alguém com uma sessão roubada) precisa entrar de novo.
    invalidar_sessoes(db, u.id)
    auditar(db, u, "2fa_ligado", "usuario", u.id, request)
    db.commit()
    return AtivarOut(codigos=codigos, sessao=_sessao(db, u))


@router.post("/novos-codigos", response_model=CodigosOut)
def novos_codigos(dados: CodigoIn, request: Request, u: Usuario = Depends(usuario_atual), db: Session = Depends(get_db)):
    reg = f2.ligado(db, u.id)
    if not reg:
        raise HTTPException(status.HTTP_409_CONFLICT, "A verificação em duas etapas está desligada.")
    _confere_codigo(db, reg, dados.codigo, f"codigos:{u.id}")
    codigos = f2.gerar_recuperacao(reg)
    auditar(db, u, "2fa_novos_codigos", "usuario", u.id, request)
    db.commit()
    return CodigosOut(codigos=codigos)


@router.post("/desativar", status_code=status.HTTP_204_NO_CONTENT)
def desativar(dados: DesativarIn, request: Request, u: Usuario = Depends(usuario_atual), db: Session = Depends(get_db)):
    reg = f2.ligado(db, u.id)
    if not reg:
        raise HTTPException(status.HTTP_409_CONFLICT, "A verificação em duas etapas já está desligada.")
    _confere_senha(dados.senha, u)
    _confere_codigo(db, reg, dados.codigo, f"desativar:{u.id}")
    db.delete(reg)
    auditar(db, u, "2fa_desligado", "usuario", u.id, request)
    db.commit()


@router.post("/entrar", response_model=TokenOut)
def entrar(dados: EntrarIn, request: Request, db: Session = Depends(get_db)):
    erro = HTTPException(status.HTTP_401_UNAUTHORIZED, "O tempo para digitar o código acabou. Entre de novo com e-mail e senha.")
    d = f2.ler_desafio(dados.desafio)
    if not d:
        raise erro
    u = db.get(Usuario, int(d["sub"]))
    if not u or not u.ativo or d.get("sv", 0) != versao_sessao(db, u.id):
        raise erro
    reg = f2.ligado(db, u.id)
    if not reg:
        raise erro
    # Freio por usuário e também pelo freio de IP do login (robô tentando várias contas).
    ip = ip_cliente(request, settings().atras_de_proxy)
    if limite_login.ip.estourou(ip):
        raise HTTPException(status.HTTP_429_TOO_MANY_REQUESTS, "Muitas tentativas. Espere 15 minutos e tente de novo.")
    chave = f"entrar:{u.id}"
    _freio(chave)
    if not f2.confere(reg, dados.codigo):
        f2.limite_2fa.marca(chave)
        limite_login.ip.marca(ip)
        raise HTTPException(status.HTTP_400_BAD_REQUEST, _ERRO_CODIGO)
    f2.limite_2fa.zera(chave)
    auditar(db, u, "login", "usuario", u.id, request)
    db.commit()
    return _sessao(db, u)
