"""Regressão da V1 (DoS pré-autenticação no upload). Antes da correção, um corpo enorme
era lido e parseado antes do login; agora é cortado pelo Content-Length com 413."""
from conftest import entrar


def _multipart(tamanho: int) -> tuple[bytes, dict]:
    corpo = b"--x\r\nContent-Disposition: form-data; name=\"arquivo\"; filename=\"a\"\r\n\r\n" + b"A" * tamanho + b"\r\n--x--\r\n"
    return corpo, {"Content-Type": "multipart/form-data; boundary=x"}


def test_corpo_gigante_sem_login_cortado_antes_do_parsing(client):
    corpo, h = _multipart(50 * 1024 * 1024)  # 50 MB, sem Authorization
    r = client.post("/pacientes/1/anexos", content=corpo, headers=h)
    assert r.status_code == 413  # não chega a parsear nem a 401


def test_corpo_gigante_json_cortado(client):
    r = client.post("/pacientes", content=b'{"nome":"' + b"z" * (30 * 1024 * 1024) + b'"}',
                    headers={"Content-Type": "application/json"})
    assert r.status_code == 413


def test_content_length_negativo_recusado(client):
    r = client.post("/auth/login", content=b"{}",
                    headers={"Content-Type": "application/json", "Content-Length": "-1"})
    assert r.status_code in (400, 413)


def test_anexo_no_limite_ainda_funciona(client):
    """Correção não pode barrar um anexo legítimo dentro do limite (10 MB)."""
    auth = entrar(client)
    p = client.post("/pacientes", headers=auth, json={"nome": "Fulano", "cpf": "52998224725"}).json()
    png = b"\x89PNG\r\n\x1a\n" + b"0" * (2 * 1024 * 1024)  # 2 MB, bem abaixo do teto
    r = client.post(f"/pacientes/{p['id']}/anexos", headers=auth, files={"arquivo": ("rx.png", png, "image/png")})
    assert r.status_code == 201
