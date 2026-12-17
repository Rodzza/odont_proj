from fastapi import APIRouter, Depends, HTTPException, Request, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..db import get_db
from ..deps import auditar, invalidar_sessoes, usuario_atual, versao_sessao
from ..models import Clinica, Usuario
from ..config import settings
from ..lgpd import papel_de
from ..schemas import Desafio2FA, Login, TokenOut, UsuarioOut
from .. import dois_fatores as f2
from ..security import confere_senha, criar_token, hash_senha, ip_cliente, limite_login

router = APIRouter(prefix="/auth", tags=["auth"])

# Hash fixo para gastar o mesmo tempo quando o e-mail não existe (não revela quem tem conta).
_HASH_FALSO = hash_senha("senha-que-nao-existe-123")


@router.post("/login", response_model=TokenOut | Desafio2FA)
def login(dados: Login, request: Request, db: Session = Depends(get_db)):
    email = dados.email.lower()
    ip = ip_cliente(request, settings().atras_de_proxy)
    if limite_login.bloqueado(email, ip):
        raise HTTPException(status.HTTP_429_TOO_MANY_REQUESTS, "Muitas tentativas. Espere 15 minutos e tente de novo.")
    u = db.scalar(select(Usuario).where(Usuario.email == email))
    ok = confere_senha(dados.senha, u.senha_hash if u else _HASH_FALSO)
    if not u or not ok or not u.ativo:
        limite_login.falhou(email, ip)
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "E-mail ou senha incorretos.")
    limite_login.sucesso(email, ip)
    if f2.ligado(db, u.id):
        # Senha certa, mas falta o código do celular: devolve só um desafio de 5 minutos (não é sessão).
        return Desafio2FA(desafio=f2.criar_desafio(u.id, versao_sessao(db, u.id)))
    auditar(db, u, "login", "usuario", u.id, request)
    db.commit()
    clinica = db.get(Clinica, u.clinica_id)
    token = criar_token(u.id, u.clinica_id, versao_sessao(db, u.id))
    return TokenOut(token=token, nome=u.nome, clinica=clinica.nome if clinica else "", papel=papel_de(db, u))


@router.post("/logout", status_code=status.HTTP_204_NO_CONTENT)
def logout(request: Request, u: Usuario = Depends(usuario_atual), db: Session = Depends(get_db)):
    """Sai no servidor: invalida todas as sessões deste usuário (um token roubado para de valer)."""
    invalidar_sessoes(db, u.id)
    auditar(db, u, "logout", "usuario", u.id, request)
    db.commit()


@router.get("/eu", response_model=UsuarioOut)
def eu(u: Usuario = Depends(usuario_atual), db: Session = Depends(get_db)):
    out = UsuarioOut.model_validate(u)
    out.papel = papel_de(db, u)
    return out
