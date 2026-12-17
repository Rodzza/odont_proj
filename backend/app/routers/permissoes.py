"""O que o dentista libera para a secretária (hoje: alterar valores no financeiro)."""
from fastapi import APIRouter, Depends, Request
from pydantic import BaseModel, ConfigDict
from sqlalchemy.orm import Session

from ..db import get_db
from ..deps import auditar, usuario_atual
from ..lgpd import PermissaoSecretaria, exige_dentista, secretaria_altera_financeiro
from ..models import Usuario

router = APIRouter(prefix="/permissoes", tags=["permissoes"])


class PermissoesSecretaria(BaseModel):
    model_config = ConfigDict(extra="forbid")
    altera_financeiro: bool


@router.get("/secretaria", response_model=PermissoesSecretaria)
def ver(u: Usuario = Depends(usuario_atual), db: Session = Depends(get_db)):
    """Todo perfil lê (a tela da secretária usa para mostrar ou travar os botões)."""
    return PermissoesSecretaria(altera_financeiro=secretaria_altera_financeiro(db, u.clinica_id))


@router.put("/secretaria", response_model=PermissoesSecretaria)
def salvar(dados: PermissoesSecretaria, request: Request, u: Usuario = Depends(exige_dentista), db: Session = Depends(get_db)):
    """Só o dentista muda. Fica na auditoria quem liberou ou bloqueou e quando."""
    p = db.get(PermissaoSecretaria, u.clinica_id) or PermissaoSecretaria(clinica_id=u.clinica_id)
    p.altera_financeiro, p.atualizado_por = dados.altera_financeiro, u.id
    db.add(p)
    auditar(db, u, "liberar" if dados.altera_financeiro else "bloquear", "permissao_financeiro", None, request)
    db.commit()
    return PermissoesSecretaria(altera_financeiro=p.altera_financeiro)
