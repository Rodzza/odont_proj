from fastapi import FastAPI, Request, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from .config import settings
from .db import Base, engine
from .routers import auth, consultas, financeiro, pacientes, periodontograma, prontuario


def criar_app() -> FastAPI:
    cfg = settings()
    if not cfg.secret_key or (cfg.ambiente == "prod" and len(cfg.secret_key) < 32):
        raise RuntimeError("Defina SECRET_KEY (32+ caracteres em produção) antes de subir o servidor.")
    if cfg.armazenamento == "supabase" and not (cfg.supabase_url and cfg.supabase_service_key):
        raise RuntimeError("ARMAZENAMENTO=supabase exige SUPABASE_URL e SUPABASE_SERVICE_KEY.")

    app = FastAPI(title=f"{cfg.app_name} API", docs_url=None if cfg.ambiente == "prod" else "/docs", redoc_url=None)
    app.add_middleware(
        CORSMiddleware,
        allow_origins=cfg.origens,
        allow_credentials=False,
        allow_methods=["GET", "POST", "PUT", "PATCH"],
        allow_headers=["Authorization", "Content-Type"],
    )

    # Corta requisição grande pelo Content-Length ANTES de qualquer parsing ou autenticação:
    # o maior corpo legítimo é um anexo (anexo_max_mb) com folga para o envelope multipart.
    # Sem isto, um upload gigante é lido e parseado antes mesmo do login (negação de serviço).
    tamanho_max = (cfg.anexo_max_mb + 2) * 1024 * 1024

    @app.middleware("http")
    async def limite_tamanho(request: Request, call_next):
        bruto = request.headers.get("content-length")
        if bruto is not None:
            try:
                tamanho = int(bruto)
            except ValueError:
                return JSONResponse({"detail": "Content-Length inválido."}, status_code=status.HTTP_400_BAD_REQUEST)
            if tamanho < 0 or tamanho > tamanho_max:
                return JSONResponse({"detail": "Requisição grande demais."}, status_code=status.HTTP_413_CONTENT_TOO_LARGE)
        return await call_next(request)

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

    Base.metadata.create_all(engine)
    return app


app = criar_app()
