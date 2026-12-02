"""Guarda os anexos dos pacientes (raio-X, fotos, PDF) — dados sensíveis de saúde (LGPD).

Dois back-ends, com a mesma interface `salvar`/`ler`:

- **disco**: pasta privada no servidor. Serve para desenvolvimento e testes. Em produção o disco do
  Render é efêmero (some a cada deploy), então não guarde prontuário aqui.
- **supabase**: bucket PRIVADO no Supabase Storage (mesma região do banco, SP). O arquivo nunca ganha
  link público; só o backend lê e grava, usando a service_role key (que fica só no servidor). O
  paciente/consultório continua acessando o arquivo pela API, com login e auditoria a cada abertura.

Escolha pelo ambiente: `ARMAZENAMENTO=supabase` em produção; `disco` (padrão) em dev/teste.
"""
import secrets

import httpx

from .config import settings

# Tipos aceitos, conferidos pelo conteúdo do arquivo (não pela extensão que o navegador manda).
ASSINATURAS: dict[str, tuple[bytes, ...]] = {
    "image/jpeg": (b"\xff\xd8\xff",),
    "image/png": (b"\x89PNG\r\n\x1a\n",),
    "application/pdf": (b"%PDF-",),
}


def tipo_pelo_conteudo(dados: bytes) -> str | None:
    if dados[:4] == b"RIFF" and dados[8:12] == b"WEBP":
        return "image/webp"
    for tipo, inicios in ASSINATURAS.items():
        if any(dados.startswith(i) for i in inicios):
            return tipo
    return None


def _nova_chave() -> str:
    return secrets.token_urlsafe(24)


# ---------- Back-end: disco (dev/teste) ----------

from pathlib import Path  # noqa: E402


def _pasta(clinica_id: int) -> Path:
    p = Path(settings().pasta_anexos).resolve() / str(clinica_id)
    p.mkdir(parents=True, exist_ok=True)
    return p


def _salvar_disco(clinica_id: int, dados: bytes) -> str:
    chave = _nova_chave()
    (_pasta(clinica_id) / chave).write_bytes(dados)
    return chave


def _ler_disco(clinica_id: int, chave: str) -> bytes:
    # A chave vem do banco (gerada por nós), nunca do usuário; ainda assim, confere o caminho.
    base = _pasta(clinica_id)
    arquivo = (base / chave).resolve()
    if base not in arquivo.parents:
        raise FileNotFoundError(chave)
    return arquivo.read_bytes()


# ---------- Back-end: Supabase Storage (bucket privado) ----------


def _caminho(clinica_id: int, chave: str) -> str:
    # Uma pasta por consultório dentro do bucket. A chave é gerada por nós (token aleatório).
    if "/" in chave or "\\" in chave or chave in ("", ".", ".."):
        raise FileNotFoundError(chave)
    return f"{clinica_id}/{chave}"


def _url_objeto(clinica_id: int, chave: str) -> str:
    cfg = settings()
    base = cfg.supabase_url.rstrip("/")
    return f"{base}/storage/v1/object/{cfg.supabase_bucket}/{_caminho(clinica_id, chave)}"


def _headers() -> dict[str, str]:
    chave = settings().supabase_service_key
    return {"Authorization": f"Bearer {chave}", "apikey": chave}


def _salvar_supabase(clinica_id: int, dados: bytes) -> str:
    chave = _nova_chave()
    r = httpx.post(
        _url_objeto(clinica_id, chave),
        content=dados,
        headers={**_headers(), "Content-Type": "application/octet-stream", "x-upsert": "false"},
        timeout=30,
    )
    r.raise_for_status()  # falha de rede/credencial vira erro 500 (o router não engole)
    return chave


def _ler_supabase(clinica_id: int, chave: str) -> bytes:
    r = httpx.get(_url_objeto(clinica_id, chave), headers=_headers(), timeout=30)
    if r.status_code == 404:
        raise FileNotFoundError(chave)
    r.raise_for_status()
    return r.content


# ---------- Seleção do back-end ----------


def salvar(clinica_id: int, dados: bytes) -> str:
    if settings().armazenamento == "supabase":
        return _salvar_supabase(clinica_id, dados)
    return _salvar_disco(clinica_id, dados)


def ler(clinica_id: int, chave: str) -> bytes:
    if settings().armazenamento == "supabase":
        return _ler_supabase(clinica_id, chave)
    return _ler_disco(clinica_id, chave)
