"""Verificação em duas etapas (2FA) por código de aplicativo (TOTP: Google Authenticator, Authy, 1Password...).

Opcional por usuário (dentista ou secretária). Com ela ligada, a senha sozinha não entra: o login
devolve um "desafio" de 5 minutos e só o código de 6 dígitos do celular (ou um código de
recuperação de uso único) troca o desafio pela sessão.

- O código só vale uma vez (guardamos o último passo de 30 s usado): quem vir o código por cima
  do ombro não consegue reutilizá-lo.
- Códigos de recuperação: 8, mostrados uma única vez; guardamos só o hash (SHA-256; são aleatórios
  e longos, não precisam de Argon2). Cada um entra uma vez.
- O desafio é um JWT assinado com outra chave (derivada da SECRET_KEY): não serve como sessão.
- Perdeu o celular e os códigos? O suporte desliga pela linha de comando:
  `python -m app.cli desligar-2fa --email ...` (depois de conferir a identidade da pessoa).
"""
import hashlib
import hmac
import json
import secrets
import time
from datetime import datetime, timedelta, timezone

import jwt
import pyotp
import segno
from sqlalchemy import Boolean, DateTime, ForeignKey, Integer, String, Text
from sqlalchemy.orm import Mapped, Session, mapped_column

from .config import settings
from .db import Base
from .models import agora
from .security import ALGORITMO, _Janela

EMISSOR = "DentFlow"
PASSO = 30
DESAFIO_MIN = 5
QTD_RECUPERACAO = 8
_ALFABETO = "abcdefghjkmnpqrstuvwxyz23456789"  # sem 0/o, 1/l/i: fácil de digitar

# Freio do código: 5 erros por usuário a cada 15 min (1 milhão de combinações -> inviável adivinhar).
limite_2fa = _Janela(maximo=5, janela=15 * 60)


class DoisFatores(Base):
    """Uma linha por usuário que começou a configurar. `ativo` só vira True depois do primeiro código certo."""

    __tablename__ = "dois_fatores"
    usuario_id: Mapped[int] = mapped_column(ForeignKey("usuario.id"), primary_key=True)
    clinica_id: Mapped[int] = mapped_column(ForeignKey("clinica.id"), index=True)
    segredo: Mapped[str] = mapped_column(String(64))
    ativo: Mapped[bool] = mapped_column(Boolean, default=False)
    ultimo_passo: Mapped[int] = mapped_column(Integer, default=0)
    recuperacao: Mapped[str] = mapped_column(Text, default="[]")  # JSON: hashes dos códigos ainda não usados
    criado_em: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=agora)
    ativado_em: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


def ligado(db: Session, usuario_id: int) -> DoisFatores | None:
    r = db.get(DoisFatores, usuario_id)
    return r if r and r.ativo else None


def novo_segredo() -> str:
    return pyotp.random_base32()  # 160 bits


def uri(segredo: str, email: str) -> str:
    return pyotp.TOTP(segredo).provisioning_uri(name=email, issuer_name=EMISSOR)


def qr_svg(texto: str) -> str:
    """QR Code em SVG (data URI) para a tela mostrar num <img>: nada de HTML vindo do servidor."""
    return segno.make(texto, error="m").svg_data_uri(scale=5, border=2)


def _limpa(codigo: str) -> str:
    return "".join(ch for ch in codigo.lower() if ch.isalnum())


def _hash(codigo: str) -> str:
    return hashlib.sha256(_limpa(codigo).encode()).hexdigest()


def gerar_recuperacao(reg: DoisFatores) -> list[str]:
    codigos = ["".join(secrets.choice(_ALFABETO) for _ in range(10)) for _ in range(QTD_RECUPERACAO)]
    reg.recuperacao = json.dumps([_hash(c) for c in codigos])
    return [f"{c[:5]}-{c[5:]}" for c in codigos]


def restantes(reg: DoisFatores) -> int:
    return len(json.loads(reg.recuperacao or "[]"))


def confere_totp(reg: DoisFatores, codigo: str) -> bool:
    """Aceita o código do passo atual e de 1 passo antes/depois (relógio do celular adiantado ou
    atrasado), mas nunca um passo já usado."""
    codigo = _limpa(codigo)
    if len(codigo) != 6 or not codigo.isdigit():
        return False
    totp = pyotp.TOTP(reg.segredo)
    atual = int(time.time()) // PASSO
    for passo in (atual - 1, atual, atual + 1):
        if passo > (reg.ultimo_passo or 0) and hmac.compare_digest(totp.at(passo * PASSO), codigo):
            reg.ultimo_passo = passo
            return True
    return False


def confere_recuperacao(reg: DoisFatores, codigo: str) -> bool:
    if len(_limpa(codigo)) != 10:
        return False
    alvo = _hash(codigo)
    lista = json.loads(reg.recuperacao or "[]")
    for h in lista:
        if hmac.compare_digest(h, alvo):
            lista.remove(h)  # uso único
            reg.recuperacao = json.dumps(lista)
            return True
    return False


def confere(reg: DoisFatores, codigo: str) -> bool:
    """Código do aplicativo (6 dígitos) ou de recuperação (xxxxx-xxxxx)."""
    return confere_totp(reg, codigo) or confere_recuperacao(reg, codigo)


def _chave_desafio() -> str:
    # Outra chave: um desafio nunca passa por ler_token (sessão), e vice-versa.
    return hmac.new(settings().secret_key.encode(), b"dentflow-2fa-desafio", hashlib.sha256).hexdigest()


def criar_desafio(usuario_id: int, versao_sessao: int) -> str:
    t = datetime.now(timezone.utc)
    payload = {"sub": str(usuario_id), "typ": "2fa", "sv": versao_sessao, "iat": t, "exp": t + timedelta(minutes=DESAFIO_MIN)}
    return jwt.encode(payload, _chave_desafio(), algorithm=ALGORITMO)


def ler_desafio(desafio: str) -> dict | None:
    try:
        d = jwt.decode(desafio, _chave_desafio(), algorithms=[ALGORITMO], options={"require": ["exp", "sub"]})
    except jwt.PyJWTError:
        return None
    return d if d.get("typ") == "2fa" else None
