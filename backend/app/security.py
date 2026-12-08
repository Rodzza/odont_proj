"""Senhas (Argon2), tokens (JWT) e limite de tentativas de login."""
import hashlib
import re
import time
from datetime import datetime, timedelta, timezone

import jwt
from argon2 import PasswordHasher
from argon2.exceptions import VerificationError

from sqlalchemy import delete, func, select

from .config import settings
from .db import SessionLocal
from .models import TentativaLogin

_ph = PasswordHasher()
ALGORITMO = "HS256"


def hash_senha(senha: str) -> str:
    return _ph.hash(senha)


def confere_senha(senha: str, hash_: str) -> bool:
    try:
        return _ph.verify(hash_, senha)
    except VerificationError:
        return False
    except Exception:  # hash inválido no banco
        return False


def problema_na_senha(senha: str) -> str | None:
    """Regra mínima: 10+ caracteres, com letra e número."""
    if len(senha) < 10:
        return "A senha precisa de pelo menos 10 caracteres."
    if not re.search(r"[A-Za-zÀ-ÿ]", senha) or not re.search(r"\d", senha):
        return "A senha precisa ter letras e números."
    return None


def criar_token(usuario_id: int, clinica_id: int, versao_sessao: int = 0) -> str:
    agora = datetime.now(timezone.utc)
    payload = {
        "sub": str(usuario_id), "cli": clinica_id, "sv": versao_sessao,
        "iat": agora, "exp": agora + timedelta(minutes=settings().token_minutes),
    }
    return jwt.encode(payload, settings().secret_key, algorithm=ALGORITMO)


def ler_token(token: str) -> dict | None:
    try:
        return jwt.decode(token, settings().secret_key, algorithms=[ALGORITMO], options={"require": ["exp", "sub"]})
    except jwt.PyJWTError:
        return None


class LimiteTentativas:
    """Freio de força bruta em três frentes, para não depender de um único identificador:

    - e-mail+IP: ataque direcionado a uma conta de um mesmo ponto (barato, trava rápido);
    - e-mail: a mesma conta atacada de vários IPs (ex.: X-Forwarded-For girando), protege a conta
      e o custo de CPU do Argon2 mesmo quando o IP não é confiável;
    - IP: uma senha comum testada em várias contas do mesmo ponto (password spraying).

    As falhas ficam no banco (tabela tentativa_login), não na memória do servidor: com 2 ou mais
    servidores atrás do balanceador, o limite é o mesmo em todos. E-mail e IP entram só como hash.
    """

    def __init__(self, por_email_ip: int = 5, por_email: int = 15, por_ip: int = 50, janela: int = 15 * 60):
        self.maximos = {"ei": por_email_ip, "e": por_email, "i": por_ip}
        self.janela = janela

    @staticmethod
    def _chaves(email: str, ip: str) -> dict[str, str]:
        brutas = {"ei": f"{email}|{ip}", "e": email, "i": ip}
        return {f: hashlib.sha256(f"{f}|{v}".encode()).hexdigest() for f, v in brutas.items()}

    def bloqueado(self, email: str, ip: str) -> bool:
        chaves = self._chaves(email, ip)
        desde = time.time() - self.janela
        with SessionLocal() as db:
            contagem = dict(db.execute(
                select(TentativaLogin.chave, func.count())
                .where(TentativaLogin.chave.in_(chaves.values()), TentativaLogin.momento > desde)
                .group_by(TentativaLogin.chave)
            ).all())
        return any(contagem.get(chaves[f], 0) >= m for f, m in self.maximos.items())

    def falhou(self, email: str, ip: str) -> None:
        agora = time.time()
        with SessionLocal() as db:
            # Faxina: o que saiu da janela não conta mais (o índice em `momento` deixa isso barato).
            db.execute(delete(TentativaLogin).where(TentativaLogin.momento <= agora - self.janela))
            db.add_all(TentativaLogin(chave=c, momento=agora) for c in self._chaves(email, ip).values())
            db.commit()

    def sucesso(self, email: str, ip: str) -> None:
        # Só zera o alvo direcionado; os freios por e-mail e por IP seguem valendo para outros atores.
        with SessionLocal() as db:
            db.execute(delete(TentativaLogin).where(TentativaLogin.chave == self._chaves(email, ip)["ei"]))
            db.commit()

    def reset(self) -> None:
        """Zera tudo (usado nos testes)."""
        with SessionLocal() as db:
            db.execute(delete(TentativaLogin))
            db.commit()


def ip_cliente(request, confiar_proxy: bool) -> str:
    """IP de quem fez a requisição.

    Atrás do proxy do Render (`confiar_proxy`), usa o ÚLTIMO IP do X-Forwarded-For — o que o próprio
    proxy acrescenta, igual ao endereço real do cliente. IPs que o cliente injeta à esquerda do
    cabeçalho são ignorados, então girar o X-Forwarded-For não dribla o limite. Sem proxy confiável,
    usa o endereço da conexão e ignora o cabeçalho (que seria totalmente forjável)."""
    if confiar_proxy:
        xff = request.headers.get("x-forwarded-for")
        if xff:
            ultimo = xff.split(",")[-1].strip()
            if ultimo:
                return ultimo
    return request.client.host if request.client else "?"


limite_login = LimiteTentativas()
