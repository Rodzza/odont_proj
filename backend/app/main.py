import logging

from fastapi import Depends, FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware

from .config import settings
from .routers import gestao  # painel financeiro, despesas e materiais
from sqlalchemy import text

from .db import Base, engine
from . import cancelamento, planos  # noqa: F401  (registra as tabelas assinatura, cancelamento e reembolso)
from .lgpd import exige_dentista, proteger_tabelas
from .routers import cadastro  # Criar conta (cadastro self-service)
from .routers import permissoes  # o que o dentista libera para a secretária
from .erros import LimiteCorpo, instalar_tratadores
from .routers import ajuda, assinatura, auth, consentimento, consultas, financeiro, onboarding, pacientes, periodontograma, prontuario
from . import models_especialidades  # noqa: F401  (tabelas das especialidades em stand-by)
from .routers import ortodontia
from .ia import vetores  # registra a tabela trecho_vetor
from .routers import ia
from .routers import dois_fatores  # verificação em duas etapas (TOTP)
from .protecao import LimitePorIP, OrigemCloudflare


def criar_app() -> FastAPI:
    cfg = settings()
    if not cfg.secret_key or (cfg.ambiente == "prod" and len(cfg.secret_key) < 32):
        raise RuntimeError("Defina SECRET_KEY (32+ caracteres em produção) antes de subir o servidor.")
    if cfg.armazenamento == "supabase" and not (cfg.supabase_url and cfg.supabase_service_key):
        raise RuntimeError("ARMAZENAMENTO=supabase exige SUPABASE_URL e SUPABASE_SERVICE_KEY.")

    prod = cfg.ambiente == "prod"
    # Em produção não publica documentação nem o esquema da API (/docs e /openapi.json).
    app = FastAPI(
        title=f"{cfg.app_name} API", docs_url=None if prod else "/docs", redoc_url=None,
        openapi_url=None if prod else "/openapi.json",
    )
    # Adicionados ANTES do CORS para ficarem por dentro dele: o 429/403 sai com o cabeçalho de CORS
    # e a tela consegue mostrar a mensagem em vez de "sem conexão".
    app.add_middleware(LimitePorIP, por_minuto=cfg.limite_por_minuto, confiar_proxy=cfg.atras_de_proxy)
    app.add_middleware(OrigemCloudflare, segredo=cfg.segredo_origem)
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

    for r in (auth.router, pacientes.router, consultas.router, financeiro.router, assinatura.router, ajuda.router, onboarding.router, ortodontia.router_modulos, ia.router):
        app.include_router(r)
    # Prontuário clínico e TCLE (dado de saúde): só o perfil dentista, conferido no servidor.
    for r in (prontuario.router, periodontograma.router, consentimento.router, ortodontia.router, ia.router_clinico, ia.router_historico):
        app.include_router(r, dependencies=[Depends(exige_dentista)])

    app.include_router(dois_fatores.router)
    app.include_router(cadastro.router)
    app.include_router(permissoes.router)

    app.include_router(gestao.router)
    # A busca entre pacientes precisa do pgvector. Se o banco não tiver a extensão, o resto do
    # sistema sobe normal e só a tabela trecho_vetor fica de fora (a busca responde erro).
    vetor = vetores.TrechoVetor.__table__
    Base.metadata.create_all(engine, tables=[t for t in Base.metadata.sorted_tables if t is not vetor])
    try:
        with engine.begin() as c:
            if engine.dialect.name == "postgresql":
                c.execute(text("CREATE EXTENSION IF NOT EXISTS vector"))
            vetor.create(c, checkfirst=True)
            if engine.dialect.name == "postgresql":
                c.execute(text("CREATE INDEX IF NOT EXISTS ix_trecho_hnsw ON trecho_vetor USING hnsw (embedding vector_cosine_ops)"))
    except Exception as e:  # sem pgvector ou sem permissão
        logging.getLogger(__name__).warning("Busca entre pacientes desligada: pgvector indisponível (%s)", type(e).__name__)
    proteger_tabelas(engine)  # Supabase: RLS ligado em toda tabela (inclusive as novas)
    return app


app = criar_app()
