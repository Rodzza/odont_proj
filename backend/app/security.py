"""Senhas (Argon2), tokens (JWT) e limite de tentativas de login."""
import re
import time
from collections import defaultdict, deque
from datetime import datetime, timedelta, timezone

import jwt
from argon2 import PasswordHasher
from argon2.exceptions import VerificationError

from .config import settings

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


class _Janela:
    """Conta eventos por chave dentro de uma janela deslizante de `janela` segundos."""

    def __init__(self, maximo: int, janela: int):
        self.maximo, self.janela = maximo, janela
        self._eventos: dict[str, deque[float]] = defaultdict(deque)

    def _limpa(self, chave: str, agora: float) -> deque[float]:
        q = self._eventos[chave]
        while q and agora - q[0] > self.janela:
            q.popleft()
        if not q:
            self._eventos.pop(chave, None)
        return q

    def estourou(self, chave: str) -> bool:
        return len(self._limpa(chave, time.monotonic())) >= self.maximo

    def marca(self, chave: str) -> None:
        self._eventos.setdefault(chave, deque()).append(time.monotonic())

    def zera(self, chave: str) -> None:
        self._eventos.pop(chave, None)

    def zera_tudo(self) -> None:
        self._eventos.clear()


class LimiteTentativas:
    """Freio de força bruta em três frentes, para não depender de um único identificador:

    - e-mail+IP: ataque direcionado a uma conta de um mesmo ponto (barato, trava rápido);
    - e-mail: a mesma conta atacada de vários IPs (ex.: X-Forwarded-For girando), protege a conta
      e o custo de CPU do Argon2 mesmo quando o IP não é confiável;
    - IP: uma senha comum testada em várias contas do mesmo ponto (password spraying).

    Em memória: suficiente para uma instância. Com mais de uma instância no Render, mover para um
    store compartilhado (ex.: tabela no Postgres ou Redis); ver README.
    """

    def __init__(self, por_email_ip: int = 5, por_email: int = 15, por_ip: int = 50, janela: int = 15 * 60):
        self.email_ip = _Janela(por_email_ip, janela)
        self.email = _Janela(por_email, janela)
        self.ip = _Janela(por_ip, janela)

    def bloqueado(self, email: str, ip: str) -> bool:
        return self.email_ip.estourou(f"{email}|{ip}") or self.email.estourou(email) or self.ip.estourou(ip)

    def falhou(self, email: str, ip: str) -> None:
        self.email_ip.marca(f"{email}|{ip}")
        self.email.marca(email)
        self.ip.marca(ip)

    def sucesso(self, email: str, ip: str) -> None:
        # Só zera o alvo direcionado; os freios por e-mail e por IP seguem valendo para outros atores.
        self.email_ip.zera(f"{email}|{ip}")

    def reset(self) -> None:
        """Zera tudo (usado nos testes)."""
        self.email_ip._eventos.clear()
        self.email._eventos.clear()
        self.ip._eventos.clear()


def ip_cliente(request, confiar_proxy: bool) -> str:
    """IP de quem fez a requisição.

    Atrás do proxy do Render (`confiar_proxy`), usa o ÚLTIMO IP do X-Forwarded-For — o que o próprio
    proxy acrescenta, igual ao endereço real do cliente. IPs que o cliente injeta à esquerda do
    cabeçalho são ignorados, então girar o X-Forwarded-For não dribla o limite. Sem proxy confiável,
    usa o endereço da conexão e ignora o cabeçalho (que seria totalmente forjável).

    Com o Cloudflare na frente (SEGREDO_ORIGEM definido), o último IP do X-Forwarded-For é o do
    servidor do Cloudflare, compartilhado por muitos clientes. Aí vale o CF-Connecting-IP, que o
    Cloudflare sempre sobrescreve, e a trava OrigemCloudflare garante que a requisição passou por ele."""
    if settings().segredo_origem:
        cf = request.headers.get("cf-connecting-ip", "").strip()
        if cf:
            return cf
    if confiar_proxy:
        xff = request.headers.get("x-forwarded-for")
        if xff:
            ultimo = xff.split(",")[-1].strip()
            if ultimo:
                return ultimo
    return request.client.host if request.client else "?"


limite_login = LimiteTentativas()
