from fastapi import Depends, HTTPException, Request, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.orm import Session

from .db import get_db
from .models import Auditoria, Usuario
from .security import ler_token

_bearer = HTTPBearer(auto_error=False)


# Com a assinatura suspensa o consultório continua VENDO tudo (o prontuário é dele),
# mas não grava nada novo até regularizar. Estas rotas continuam livres para isso.
_LIVRES_SUSPENSO = ("/auth", "/plano")


def usuario_atual(
    request: Request, cred: HTTPAuthorizationCredentials | None = Depends(_bearer), db: Session = Depends(get_db)
) -> Usuario:
    erro = HTTPException(status.HTTP_401_UNAUTHORIZED, "Sessão expirada. Entre de novo.", headers={"WWW-Authenticate": "Bearer"})
    if not cred:
        raise erro
    dados = ler_token(cred.credentials)
    if not dados:
        raise erro
    u = db.get(Usuario, int(dados["sub"]))
    if not u or not u.ativo or u.clinica_id != dados.get("cli"):
        raise erro
    if request.method not in ("GET", "HEAD") and not request.url.path.startswith(_LIVRES_SUSPENSO):
        from .planos import SUSPENSA, assinatura_da_clinica  # import aqui: planos importa deps

        a = assinatura_da_clinica(db, u.clinica_id)
        if a and a.situacao == SUSPENSA:
            raise HTTPException(
                status.HTTP_402_PAYMENT_REQUIRED,
                "Assinatura suspensa: dá para consultar tudo, mas não gravar. Regularize em Plano.",
            )
    return u


def auditar(db: Session, u: Usuario, acao: str, entidade: str, entidade_id: int | None, request: Request | None = None) -> None:
    ip = request.client.host if request and request.client else None
    db.add(Auditoria(clinica_id=u.clinica_id, usuario_id=u.id, acao=acao, entidade=entidade, entidade_id=entidade_id, ip=ip))
