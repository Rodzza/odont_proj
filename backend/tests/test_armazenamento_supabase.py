"""Back-end de armazenamento Supabase (bucket privado), testado com httpx mockado — sem bucket real.
Garante: caminho por consultório, uso da service_role key, 404 vira 'arquivo não encontrado', e que
o conteúdo nunca ganha link público (só PUT/GET autenticados no endpoint de object)."""
import httpx
import pytest

from app import armazenamento
from app.config import settings


@pytest.fixture
def supabase_env(monkeypatch):
    monkeypatch.setenv("ARMAZENAMENTO", "supabase")
    monkeypatch.setenv("SUPABASE_URL", "https://proj.supabase.co")
    monkeypatch.setenv("SUPABASE_BUCKET", "anexos")
    monkeypatch.setenv("SUPABASE_SERVICE_KEY", "service-role-secreta")
    settings.cache_clear()
    yield
    settings.cache_clear()


def test_salvar_envia_para_o_bucket_com_a_service_key(supabase_env, monkeypatch):
    chamadas = {}

    def fake_post(url, content, headers, timeout):
        chamadas.update(url=url, content=content, headers=headers)
        return httpx.Response(200, request=httpx.Request("POST", url))

    monkeypatch.setattr(httpx, "post", fake_post)
    chave = armazenamento.salvar(7, b"bytes-do-raiox")
    assert chamadas["url"] == f"https://proj.supabase.co/storage/v1/object/anexos/7/{chave}"
    assert chamadas["headers"]["Authorization"] == "Bearer service-role-secreta"
    assert chamadas["content"] == b"bytes-do-raiox"


def test_ler_devolve_o_conteudo(supabase_env, monkeypatch):
    def fake_get(url, headers, timeout):
        assert url.endswith("/storage/v1/object/anexos/7/abc")
        assert headers["apikey"] == "service-role-secreta"
        return httpx.Response(200, content=b"conteudo", request=httpx.Request("GET", url))

    monkeypatch.setattr(httpx, "get", fake_get)
    assert armazenamento.ler(7, "abc") == b"conteudo"


def test_arquivo_inexistente_vira_filenotfound(supabase_env, monkeypatch):
    monkeypatch.setattr(httpx, "get", lambda url, headers, timeout: httpx.Response(404, request=httpx.Request("GET", url)))
    with pytest.raises(FileNotFoundError):
        armazenamento.ler(7, "sumiu")


def test_chave_com_barra_e_recusada(supabase_env, monkeypatch):
    monkeypatch.setattr(httpx, "get", lambda *a, **k: pytest.fail("não deveria chamar a rede"))
    with pytest.raises(FileNotFoundError):
        armazenamento.ler(7, "../outro-consultorio/segredo")


def test_disco_continua_sendo_o_padrao():
    settings.cache_clear()
    assert settings().armazenamento == "disco"
