"""Plano do consultório e pagamento pela Stripe.

- GET  /plano           plano atual, o que ele libera e a tabela de planos
- POST /plano/checkout  assina (abre o Checkout da Stripe) ou troca de plano
- POST /plano/portal    abre o portal da Stripe (cartão, notas, cancelar)
- POST /stripe/webhook  a Stripe avisa pagamento, troca, atraso e cancelamento

Chaves só por variável de ambiente (STRIPE_*). O webhook só aceita chamadas
assinadas com STRIPE_WEBHOOK_SECRET.
"""
import json
import logging
from datetime import datetime, timezone
from typing import Literal

import stripe
from fastapi import APIRouter, Depends, HTTPException, Request, status
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..config import settings
from ..db import get_db
from ..deps import auditar, usuario_atual
from ..models import Usuario
from ..planos import (
    ATIVA,
    PENDENTE,
    PLANOS,
    SUSPENSA,
    VENDIDOS,
    Assinatura,
    assinatura_da_clinica,
    plano_efetivo,
    recursos_da_clinica,
    situacao_da_stripe,
)

router = APIRouter(tags=["plano"])
log = logging.getLogger(__name__)


# ---------- Schemas ----------


class PlanoOut(BaseModel):
    codigo: str
    nome: str
    preco: int
    dentistas: int | None
    secretarias: int | None
    destaques: list[str]
    para_quem: str
    disponivel: bool  # preço configurado na Stripe


class MeuPlanoOut(BaseModel):
    plano: str
    nome: str
    situacao: str
    recursos: list[str]
    fim_periodo: datetime | None
    pode_gerenciar: bool  # já tem cadastro na Stripe (portal)
    pagamento_configurado: bool
    planos: list[PlanoOut]


class CheckoutIn(BaseModel):
    plano: Literal["essencial", "profissional", "clinica"]


class LinkOut(BaseModel):
    url: str | None  # None quando a troca de plano já foi feita direto
    mensagem: str = ""


# ---------- Stripe ----------


def _precos() -> dict[str, str]:
    cfg = settings()
    return {
        "essencial": cfg.stripe_price_essencial,
        "profissional": cfg.stripe_price_profissional,
        "clinica": cfg.stripe_price_clinica,
    }


def _plano_do_preco(price_id: str | None) -> str | None:
    return next((cod for cod, p in _precos().items() if p and p == price_id), None)


def _chave() -> str:
    chave = settings().stripe_secret_key
    if not chave:
        raise HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, "Pagamento ainda não configurado. Fale com o suporte do DentFlow.")
    return chave


def _origem(request: Request) -> str:
    """Volta do pagamento para o mesmo endereço do app de onde a pessoa saiu (se for um dos nossos)."""
    origens = settings().origens
    o = (request.headers.get("origin") or "").rstrip("/")
    return o if o in origens else origens[0]


def _ts(v: int | None) -> datetime | None:
    return datetime.fromtimestamp(v, tz=timezone.utc) if v else None


def _aplicar(db: Session, a: Assinatura, sub: dict, evento_em: int) -> None:
    """Grava no consultório o que a Stripe diz da assinatura."""
    if evento_em and evento_em < a.evento_em:
        return  # evento antigo chegando atrasado
    itens = (sub.get("items") or {}).get("data") or [{}]
    preco = (itens[0].get("price") or {}).get("id")
    plano = _plano_do_preco(preco) or (sub.get("metadata") or {}).get("plano")
    if plano in PLANOS:
        a.plano = plano
    a.situacao = situacao_da_stripe(sub.get("status", ""))
    a.stripe_assinatura = sub.get("id") or a.stripe_assinatura
    if sub.get("customer"):
        a.stripe_cliente = sub["customer"]
    # Em versões novas da API o fim do período fica no item, não na assinatura.
    a.fim_periodo = _ts(sub.get("current_period_end") or itens[0].get("current_period_end"))
    if evento_em:
        a.evento_em = evento_em


def _ou_cria(db: Session, clinica_id: int) -> Assinatura:
    a = assinatura_da_clinica(db, clinica_id)
    if not a:
        # Quem vinha do Fundador continua com tudo até a Stripe confirmar o pagamento.
        a = Assinatura(clinica_id=clinica_id, plano="fundador", situacao=ATIVA)
        db.add(a)
        db.flush()
    return a


# ---------- Rotas do app ----------


@router.get("/plano", response_model=MeuPlanoOut)
def meu_plano(u: Usuario = Depends(usuario_atual), db: Session = Depends(get_db)):
    a = assinatura_da_clinica(db, u.clinica_id)
    plano, sit = plano_efetivo(a)
    precos = _precos()
    pago = bool(settings().stripe_secret_key)
    return MeuPlanoOut(
        plano=plano.codigo,
        nome=plano.nome,
        situacao=sit,
        recursos=sorted(recursos_da_clinica(db, u.clinica_id)),
        fim_periodo=a.fim_periodo if a else None,
        pode_gerenciar=bool(pago and a and a.stripe_cliente),
        pagamento_configurado=pago,
        planos=[
            PlanoOut(
                codigo=p.codigo, nome=p.nome, preco=p.preco, dentistas=p.dentistas, secretarias=p.secretarias,
                destaques=list(p.destaques), para_quem=p.para_quem, disponivel=bool(pago and precos[p.codigo]),
            )
            for p in VENDIDOS
        ],
    )


@router.post("/plano/checkout", response_model=LinkOut)
def assinar(dados: CheckoutIn, request: Request, u: Usuario = Depends(usuario_atual), db: Session = Depends(get_db)):
    chave = _chave()
    preco = _precos()[dados.plano]
    if not preco:
        raise HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, "Este plano ainda não está à venda.")
    a = _ou_cria(db, u.clinica_id)
    nome = PLANOS[dados.plano].nome

    # Já assina: troca o plano na mesma assinatura (a Stripe cobra ou credita a diferença).
    if a.stripe_assinatura and a.situacao != SUSPENSA:
        if a.plano == dados.plano:
            return LinkOut(url=None, mensagem=f"Você já está no plano {nome}.")
        sub = stripe.Subscription.retrieve(a.stripe_assinatura, api_key=chave).to_dict()
        item = sub["items"]["data"][0]["id"]
        nova = stripe.Subscription.modify(
            a.stripe_assinatura,
            api_key=chave,
            items=[{"id": item, "price": preco}],
            proration_behavior="create_prorations",
            metadata={"clinica_id": str(u.clinica_id), "plano": dados.plano},
        ).to_dict()
        _aplicar(db, a, nova, 0)
        auditar(db, u, "trocar_plano", "assinatura", a.id, request)
        db.commit()
        return LinkOut(url=None, mensagem=f"Pronto: agora você está no plano {nome}.")

    origem = _origem(request)
    meta = {"clinica_id": str(u.clinica_id), "plano": dados.plano}
    params: dict = {
        "mode": "subscription",
        "line_items": [{"price": preco, "quantity": 1}],
        "client_reference_id": str(u.clinica_id),
        "metadata": meta,
        "subscription_data": {"metadata": meta},
        "success_url": f"{origem}/?plano=ok",
        "cancel_url": f"{origem}/?plano=cancelado",
        "locale": "pt-BR",
        "allow_promotion_codes": True,  # cupom de fundador
    }
    if a.stripe_cliente:
        params["customer"] = a.stripe_cliente
    else:
        params["customer_email"] = u.email
    sessao = stripe.checkout.Session.create(api_key=chave, **params)
    auditar(db, u, "abrir_checkout", "assinatura", a.id, request)
    db.commit()
    return LinkOut(url=sessao["url"])


@router.post("/plano/portal", response_model=LinkOut)
def portal(request: Request, u: Usuario = Depends(usuario_atual), db: Session = Depends(get_db)):
    chave = _chave()
    a = assinatura_da_clinica(db, u.clinica_id)
    if not a or not a.stripe_cliente:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Ainda não há assinatura paga neste consultório.")
    s = stripe.billing_portal.Session.create(api_key=chave, customer=a.stripe_cliente, return_url=f"{_origem(request)}/?plano=voltou")
    return LinkOut(url=s["url"])


# ---------- Webhook ----------


@router.post("/stripe/webhook", include_in_schema=False)
async def webhook(request: Request, db: Session = Depends(get_db)):
    segredo = settings().stripe_webhook_secret
    if not segredo:
        raise HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, "Webhook não configurado.")
    corpo = await request.body()
    try:
        stripe.Webhook.construct_event(corpo, request.headers.get("stripe-signature"), segredo)
    except (ValueError, stripe.SignatureVerificationError):
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Assinatura do webhook inválida.")
    evento = json.loads(corpo)
    tipo, obj, quando = evento.get("type", ""), evento["data"]["object"], int(evento.get("created") or 0)

    if tipo == "checkout.session.completed" and obj.get("mode") == "subscription":
        try:
            clinica_id = int(obj.get("client_reference_id") or (obj.get("metadata") or {}).get("clinica_id"))
        except (TypeError, ValueError):
            log.warning("checkout sem consultório: %s", obj.get("id"))
            return {"ok": True}
        a = _ou_cria(db, clinica_id)
        a.stripe_cliente = obj.get("customer") or a.stripe_cliente
        a.stripe_assinatura = obj.get("subscription") or a.stripe_assinatura
        plano = (obj.get("metadata") or {}).get("plano")
        if obj.get("payment_status") in ("paid", "no_payment_required") and plano in PLANOS:
            a.plano, a.situacao = plano, ATIVA
        elif a.plano == "fundador":
            pass  # boleto/pix aguardando: continua como estava até a Stripe confirmar
        else:
            a.situacao = PENDENTE
        db.commit()

    elif tipo.startswith("customer.subscription."):
        a = db.scalar(select(Assinatura).where(Assinatura.stripe_assinatura == obj["id"]))
        if not a:
            try:
                a = _ou_cria(db, int((obj.get("metadata") or {}).get("clinica_id")))
            except (TypeError, ValueError):
                log.warning("assinatura sem consultório: %s", obj.get("id"))
                return {"ok": True}
        _aplicar(db, a, obj, quando)
        db.commit()

    return {"ok": True}
