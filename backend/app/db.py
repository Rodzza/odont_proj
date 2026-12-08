import logging
from collections.abc import Iterator

from sqlalchemy import create_engine, text
from sqlalchemy.engine import make_url
from sqlalchemy.orm import DeclarativeBase, Session, sessionmaker

from .config import settings

log = logging.getLogger("dentflow")

# Número fixo da trava do Postgres que serializa a criação de tabelas entre servidores.
_TRAVA_ESQUEMA = 727_001


class Base(DeclarativeBase):
    pass


def _url() -> str:
    url = settings().database_url
    if url.startswith("postgres://"):
        url = url.replace("postgres://", "postgresql+psycopg://", 1)
    elif url.startswith("postgresql://"):
        url = url.replace("postgresql://", "postgresql+psycopg://", 1)
    return url


def _engine():
    url = _url()
    cfg = settings()
    if url.startswith("sqlite"):
        # hide_parameters: num erro de SQL, o log não mostra os valores (nome, CPF, texto clínico do paciente).
        return create_engine(url, connect_args={"check_same_thread": False}, pool_pre_ping=True, hide_parameters=True)
    args = {}
    # Pooler do Supabase em modo transação (porta 6543): cada transação pode cair numa conexão
    # diferente do banco, então o psycopg não pode reaproveitar "prepared statements".
    if make_url(url).port == 6543:
        args["prepare_threshold"] = None
    return create_engine(
        url, connect_args=args, pool_pre_ping=True, hide_parameters=True,
        pool_size=cfg.db_pool, max_overflow=cfg.db_pool_extra,
        pool_recycle=300,  # renova conexão parada (o pooler/rede derrubam conexões ociosas)
    )


engine = _engine()
SessionLocal = sessionmaker(bind=engine, autoflush=False, expire_on_commit=False)


def criar_tabelas() -> None:
    """Cria as tabelas que faltam. Seguro com vários servidores subindo ao mesmo tempo.

    No Postgres, uma trava (advisory lock) faz um servidor por vez rodar o create_all — sem ela, dois
    servidores podiam tentar o mesmo CREATE TABLE juntos e um caía no deploy. Também liga o RLS em
    toda tabela que nasceu sem ele (tabela nova do backend nascia aberta para a Data API do Supabase)."""
    with engine.begin() as conn:
        if conn.dialect.name != "postgresql":
            Base.metadata.create_all(conn)
            return
        conn.execute(text("SELECT pg_advisory_xact_lock(:k)"), {"k": _TRAVA_ESQUEMA})
        Base.metadata.create_all(conn)
        for tabela in Base.metadata.sorted_tables:
            ligado = conn.scalar(
                text("SELECT relrowsecurity FROM pg_class WHERE oid = to_regclass(:t)"), {"t": f"public.{tabela.name}"}
            )
            if ligado is False:
                try:
                    with conn.begin_nested():
                        conn.execute(text(f'ALTER TABLE public."{tabela.name}" ENABLE ROW LEVEL SECURITY'))
                    log.info("RLS ligado na tabela %s", tabela.name)
                except Exception:  # sem permissão de dono: não impede o servidor de subir
                    log.warning("Não consegui ligar o RLS na tabela %s; ligue pelo painel do Supabase.", tabela.name)


def get_db() -> Iterator[Session]:
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
