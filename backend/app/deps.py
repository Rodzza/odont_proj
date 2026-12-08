from fastapi import Depends, HTTPException, Request, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.orm import Session

from .db import get_db
from .models import Auditoria, Usuario, VersaoSessao
from .config import settings
from .security import ip_cliente, ler_token

_bearer = HTTPBearer(auto_error=False)


def versao_sessao(db: Session, usuario_id: int) -> int:
    v = db.get(VersaoSessao, usuario_id)
    return v.versao if v else 0


def invalidar_sessoes(db: Session, usuario_id: int) -> None:
    """Sobe a versão de sessão do usuário: todo token já emitido deixa de valer (sair, trocar senha)."""
    v = db.get(VersaoSessao, usuario_id)
    if v:
        v.versao += 1
    else:
        db.add(VersaoSessao(usuario_id=usuario_id, versao=1))


def usuario_atual(cred: HTTPAuthorizationCredentials | None = Depends(_bearer), db: Session = Depends(get_db)) -> Usuario:
    erro = HTTPException(status.HTTP_401_UNAUTHORIZED, "Sessão expirada. Entre de novo.", headers={"WWW-Authenticate": "Bearer"})
    if not cred:
        raise erro
    dados = ler_token(cred.credentials)
    if not dados:
        raise erro
    u = db.get(Usuario, int(dados["sub"]))
    if not u or not u.ativo or u.clinica_id != dados.get("cli"):
        raise erro
    if dados.get("sv", 0) != versao_sessao(db, u.id):  # sessão revogada (saiu, trocou senha)
        raise erro
    return u


def auditar(db: Session, u: Usuario, acao: str, entidade: str, entidade_id: int | None, request: Request | None = None) -> None:
    # IP real de quem acessou (atrás do balanceador do Render, não o IP do próprio proxy).
    ip = ip_cliente(request, settings().atras_de_proxy) if request else None
    db.add(Auditoria(clinica_id=u.clinica_id, usuario_id=u.id, acao=acao, entidade=entidade, entidade_id=entidade_id, ip=ip))
