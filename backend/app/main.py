import logging

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware

from .config import settings
from .db import criar_tabelas
from .erros import LimiteCorpo, instalar_tratadores
from .routers import auth, consultas, financeiro, pacientes, periodontograma, prontuario


def criar_app() -> FastAPI:
    cfg = settings()
    if not cfg.secret_key or (cfg.ambiente == "prod" and len(cfg.secret_key) < 32):
        raise RuntimeError("Defina SECRET_KEY (32+ caracteres em produção) antes de subir o servidor.")
    if cfg.armazenamento == "supabase" and not (cfg.supabase_url and cfg.supabase_service_key):
        raise RuntimeError("ARMAZENAMENTO=supabase exige SUPABASE_URL e SUPABASE_SERVICE_KEY.")

    prod = cfg.ambiente == "prod"
    if prod and cfg.armazenamento == "disco":
        # O disco do Render é apagado a cada deploy e NÃO é compartilhado: com 2 servidores, um raio-X
        # salvo no servidor 1 não existe no 2. Antes de ligar o 2º servidor, use ARMAZENAMENTO=supabase.
        logging.getLogger("dentflow").warning(
            "ARMAZENAMENTO=disco em produção: anexos somem no deploy e não funcionam com mais de um servidor."
        )
    # Em produção não publica documentação nem o esquema da API (/docs e /openapi.json).
    app = FastAPI(
        title=f"{cfg.app_name} API", docs_url=None if prod else "/docs", redoc_url=None,
        openapi_url=None if prod else "/openapi.json",
    )
    app.add_middleware(
        CORSMiddleware,
        allow_origins=cfg.origens,
        allow_credentials=False,
        allow_methods=["GET", "POST", "PUT", "PATCH"],
        allow_headers=["Authorization", "Content-Type"],
    )

    # Corta requisição grande ANTES de qualquer parsing ou autenticação, pelo Content-Length e também
    # contando os bytes de corpo enviado em pedaços (chunked, sem Content-Length). O maior corpo
    # legítimo é um anexo (anexo_max_mb) com folga para o envelope multipart.
    app.add_middleware(LimiteCorpo, maximo=(cfg.anexo_max_mb + 2) * 1024 * 1024)
    instalar_tratadores(app, cfg.origens)

    @app.middleware("http")
    async def cabecalhos_seguranca(request: Request, call_next):
        resp = await call_next(request)
        resp.headers["X-Content-Type-Options"] = "nosniff"
        resp.headers["X-Frame-Options"] = "DENY"
        resp.headers["Referrer-Policy"] = "no-referrer"
        resp.headers["Cache-Control"] = "no-store"  # dado de saúde não fica em cache
        # HTTPS obrigatório por 2 anos (ignorado em http/localhost, onde não há TLS).
        resp.headers["Strict-Transport-Security"] = "max-age=63072000; includeSubDomains"
        # A API só devolve JSON e arquivos consumidos via fetch; nada deve ser carregado ou embutido.
        resp.headers["Content-Security-Policy"] = "default-src 'none'; frame-ancestors 'none'; base-uri 'none'"
        resp.headers["Permissions-Policy"] = "camera=(), microphone=(), geolocation=(), interest-cohort=()"
        return resp

    @app.get("/health")
    def health():
        return {"ok": True}

    for r in (auth.router, pacientes.router, consultas.router, prontuario.router, periodontograma.router, financeiro.router):
        app.include_router(r)

    criar_tabelas()
    return app


app = criar_app()
