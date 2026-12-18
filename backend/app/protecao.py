"""Proteções na porta de entrada da API (middlewares ASGI, antes de qualquer rota).

- `LimitePorIP`: teto geral de requisições por IP por minuto (LIMITE_POR_MINUTO; 0 desliga). Freia
  robô varrendo a API e abuso de CPU/banda no Render. Os freios finos continuam onde estão: login
  (security.LimiteTentativas), código 2FA, Criar conta e custo da IA.
- `OrigemCloudflare`: com SEGREDO_ORIGEM definido, só aceita requisição que traga o cabeçalho
  X-DentFlow-Origem com esse valor. Quem põe o cabeçalho é uma regra do Cloudflare (passo a passo
  no README); assim quem chamar direto o endereço .onrender.com, pulando o WAF, leva 403.
  /health (verificação do próprio Render) e /stripe/webhook (a Stripe chama direto; é assinado)
  ficam de fora.

Os dois contam por servidor (memória). Com 2+ servidores no Render cada um tem o seu teto, o que
só deixa o limite mais folgado; o freio forte fica no Cloudflare.
"""
import hmac
import time

from fastapi.responses import JSONResponse
from starlette.requests import Request

from .security import ip_cliente

CABECALHO_ORIGEM = "x-dentflow-origem"
LIVRES_ORIGEM = ("/health", "/stripe/webhook")


class LimitePorIP:
    def __init__(self, app, por_minuto: int, confiar_proxy: bool):
        self.app, self.por_minuto, self.confiar_proxy = app, por_minuto, confiar_proxy
        self._minuto = 0
        self._contas: dict[str, int] = {}

    def zera(self) -> None:
        self._contas.clear()

    async def __call__(self, scope, receive, send):
        if scope["type"] != "http" or self.por_minuto <= 0 or scope["path"] == "/health":
            return await self.app(scope, receive, send)
        minuto = int(time.monotonic() // 60)
        if minuto != self._minuto:  # janela fixa de 1 min: a memória nunca passa de 1 min de IPs
            self._minuto, self._contas = minuto, {}
        ip = ip_cliente(Request(scope), self.confiar_proxy)
        n = self._contas.get(ip, 0) + 1
        self._contas[ip] = n
        if n > self.por_minuto:
            resp = JSONResponse({"detail": "Muitas requisições seguidas. Espere um minuto e tente de novo."}, 429,
                                headers={"Retry-After": "60"})
            return await resp(scope, receive, send)
        return await self.app(scope, receive, send)


class OrigemCloudflare:
    def __init__(self, app, segredo: str):
        self.app, self.segredo = app, segredo.encode()

    async def __call__(self, scope, receive, send):
        if scope["type"] != "http" or not self.segredo or scope["path"] in LIVRES_ORIGEM:
            return await self.app(scope, receive, send)
        recebido = dict(scope["headers"]).get(CABECALHO_ORIGEM.encode(), b"")
        if not hmac.compare_digest(recebido, self.segredo):
            return await JSONResponse({"detail": "Acesso direto não permitido."}, 403)(scope, receive, send)
        return await self.app(scope, receive, send)
