"""Limite de corpo e respostas de erro que não vazam dados.

- `LimiteCorpo`: corta requisição grande ANTES de qualquer parsing ou login, inclusive quando o
  corpo vem em pedaços (Transfer-Encoding: chunked), que não tem Content-Length para conferir.
- `instalar_tratadores`: erro inesperado vira 500 genérico com um código (requestId) para achar
  no log; valor fora do limite do banco vira 422; erro de validação não devolve o que foi enviado
  (a senha, por exemplo, voltava inteira na resposta).
"""
import logging
import secrets

from fastapi import FastAPI, HTTPException, Request, status
from fastapi.encoders import jsonable_encoder
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from sqlalchemy.exc import DataError

log = logging.getLogger("dentflow")


class CorpoGrande(HTTPException):
    """Subclasse de HTTPException: o FastAPI a repassa intacta quando ela surge lendo o corpo."""

    def __init__(self) -> None:
        super().__init__(status.HTTP_413_CONTENT_TOO_LARGE, "Requisição grande demais.")


class LimiteCorpo:
    """Middleware ASGI: no máximo `maximo` bytes de corpo, contados enquanto chegam."""

    def __init__(self, app, maximo: int):
        self.app, self.maximo = app, maximo

    async def __call__(self, scope, receive, send):
        if scope["type"] != "http":
            return await self.app(scope, receive, send)

        bruto = dict(scope["headers"]).get(b"content-length")
        if bruto is not None:
            try:
                tamanho = int(bruto)
            except ValueError:
                return await JSONResponse({"detail": "Content-Length inválido."}, 400)(scope, receive, send)
            if tamanho < 0 or tamanho > self.maximo:
                return await JSONResponse({"detail": "Requisição grande demais."}, 413)(scope, receive, send)

        recebido = 0
        respondeu = False

        async def receber():
            nonlocal recebido
            msg = await receive()
            if msg["type"] == "http.request":
                recebido += len(msg.get("body", b""))
                if recebido > self.maximo:
                    raise CorpoGrande()
            return msg

        async def enviar(msg):
            nonlocal respondeu
            if msg["type"] == "http.response.start":
                respondeu = True
            await send(msg)

        try:
            await self.app(scope, receber, enviar)
        except CorpoGrande:
            if not respondeu:
                await JSONResponse({"detail": "Requisição grande demais."}, 413)(scope, receive, send)


def _cabecalhos(request: Request, origens: list[str]) -> dict[str, str]:
    """O 500 sai por fora dos middlewares; repõe CORS e os cabeçalhos básicos para o app mostrar a mensagem."""
    h = {"X-Content-Type-Options": "nosniff", "Cache-Control": "no-store"}
    origem = request.headers.get("origin", "").rstrip("/")
    if origem in origens:
        h["Access-Control-Allow-Origin"] = origem
        h["Vary"] = "Origin"
    return h


def instalar_tratadores(app: FastAPI, origens: list[str]) -> None:
    @app.exception_handler(RequestValidationError)
    async def _validacao(request: Request, exc: RequestValidationError):
        # Só onde e por quê; nunca o valor enviado (`input`), que pode ser senha, CPF ou texto clínico.
        erros = [{k: e[k] for k in ("type", "loc", "msg") if k in e} for e in exc.errors()]
        return JSONResponse({"detail": jsonable_encoder(erros)}, status.HTTP_422_UNPROCESSABLE_CONTENT)

    @app.exception_handler(DataError)
    async def _fora_do_limite(request: Request, exc: DataError):
        # Ex.: id ou valor maior que a coluna do Postgres aceita. Erro do usuário, não do servidor.
        log.warning("valor fora do limite em %s %s: %s", request.method, request.url.path, type(exc.orig).__name__)
        return JSONResponse({"detail": "Algum valor está fora do limite permitido."}, status.HTTP_422_UNPROCESSABLE_CONTENT)

    @app.exception_handler(Exception)
    async def _inesperado(request: Request, exc: Exception):
        codigo = secrets.token_hex(6)
        # Só método, caminho e tipo do erro + traceback; nada de corpo, query string ou cabeçalhos.
        log.error("erro %s em %s %s: %s", codigo, request.method, request.url.path, type(exc).__name__, exc_info=exc)
        return JSONResponse(
            {"detail": f"Erro inesperado no servidor. Se continuar, informe o código {codigo}.", "requestId": codigo},
            status.HTTP_500_INTERNAL_SERVER_ERROR,
            headers=_cabecalhos(request, origens),
        )
