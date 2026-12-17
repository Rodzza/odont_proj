"""Criar conta (cadastro self-service) e dados da clínica.

Rotas públicas (sem login), com limite por IP:
- GET  /cadastro/cnpj/{cnpj}  confere o CNPJ na Receita e devolve razão social e endereço (preenche a tela)
- GET  /cadastro/cep/{cep}    endereço do CEP
- POST /cadastro              cria consultório + dentista + dados da clínica e já devolve a sessão

Rotas com login (do próprio consultório):
- GET  /clinica/dados         dados do cadastro (sem a logo)
- POST /clinica/logo          envia/troca a logo (JPG, PNG ou WEBP, até 2 MB, armazenamento privado)
- GET  /clinica/logo          a logo, para mostrar no menu

Conta nova não tem assinatura, então segue as regras de hoje (Fundador) e cai no onboarding guiado,
que é aberto para todo consultório sem perfil.
"""
from typing import Literal

from fastapi import APIRouter, Depends, File, HTTPException, Request, Response, UploadFile, status
from pydantic import BaseModel, ConfigDict, EmailStr, Field, field_validator, model_validator
from sqlalchemy import select
from sqlalchemy.orm import Session

from .. import armazenamento, documentos as docs
from ..config import settings
from ..db import get_db
from ..deps import auditar, usuario_atual, versao_sessao
from ..dados_clinica import DadosClinica
from ..lgpd import VERSAO_PRIVACIDADE, VERSAO_TERMOS, registrar_aceite
from ..models import Clinica, Usuario
from ..schemas import TokenOut
from ..security import _Janela, criar_token, hash_senha, ip_cliente, problema_na_senha

router = APIRouter(tags=["cadastro"])

LOGO_MAX = 2 * 1024 * 1024
TIPOS_LOGO = ("image/png", "image/jpeg", "image/webp")

# Freios contra robô criando contas em massa ou usando a API como proxy de consulta de CNPJ.
limite_cadastro = _Janela(maximo=5, janela=60 * 60)  # 5 contas por IP por hora
limite_consulta = _Janela(maximo=30, janela=15 * 60)  # 30 consultas de CNPJ/CEP por IP a cada 15 min


def _freio(janela: _Janela, request: Request) -> None:
    ip = ip_cliente(request, settings().atras_de_proxy)
    if janela.estourou(ip):
        raise HTTPException(status.HTTP_429_TOO_MANY_REQUESTS, "Muitas tentativas seguidas. Espere alguns minutos e tente de novo.")
    janela.marca(ip)


def _texto(v: str) -> str:
    return " ".join(v.split())


class CadastroIn(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    clinica: str = Field(min_length=2, max_length=120)
    tipo_pessoa: Literal["fisica", "juridica"]
    documento: str = Field(max_length=20)
    cep: str = Field(max_length=10)
    logradouro: str = Field(min_length=2, max_length=160)
    numero: str = Field(min_length=1, max_length=20)
    complemento: str | None = Field(default=None, max_length=80)
    bairro: str = Field(min_length=2, max_length=80)
    cidade: str = Field(min_length=2, max_length=80)
    uf: str = Field(max_length=2)
    dentista: str = Field(min_length=3, max_length=120)
    cro_uf: str = Field(max_length=2)
    cro_numero: str = Field(max_length=10)
    email: EmailStr
    whatsapp: str = Field(max_length=20)
    senha: str = Field(min_length=1, max_length=200)
    aceite: bool  # termos de uso e política de privacidade

    @field_validator("clinica", "logradouro", "bairro", "cidade", "dentista")
    @classmethod
    def _limpa(cls, v: str) -> str:
        return _texto(v)

    @field_validator("documento", "cep", "whatsapp", "cro_numero")
    @classmethod
    def _digitos(cls, v: str) -> str:
        return docs.so_digitos(v)

    @field_validator("uf", "cro_uf")
    @classmethod
    def _uf(cls, v: str) -> str:
        v = v.upper()
        if v not in docs.UFS:
            raise ValueError("Escolha o estado (UF).")
        return v

    @model_validator(mode="after")
    def _confere(self):
        if not self.aceite:
            raise ValueError("Aceite os termos de uso e a política de privacidade para continuar.")
        if not docs.documento_valido(self.tipo_pessoa, self.documento):
            raise ValueError("CPF inválido: confira os números." if self.tipo_pessoa == "fisica" else "CNPJ inválido: confira os números.")
        if len(self.cep) != 8:
            raise ValueError("CEP inválido: são 8 números.")
        for erro in (docs.problema_no_cro(self.cro_uf, self.cro_numero), docs.problema_no_whatsapp(self.whatsapp), problema_na_senha(self.senha)):
            if erro:
                raise ValueError(erro)
        return self


class CnpjOut(BaseModel):
    razao_social: str
    nome_fantasia: str
    situacao: str
    cep: str
    logradouro: str
    numero: str
    complemento: str
    bairro: str
    cidade: str
    uf: str


class CepOut(BaseModel):
    cep: str
    logradouro: str
    bairro: str
    cidade: str
    uf: str


class DadosClinicaOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    tipo_pessoa: str
    documento: str
    documento_situacao: str
    razao_social: str | None
    cep: str
    logradouro: str
    numero: str
    complemento: str | None
    bairro: str
    cidade: str
    uf: str
    email_contato: str
    whatsapp: str
    cro_uf: str
    cro_numero: str
    cro_situacao: str
    tem_logo: bool = False


def _cnpj_na_receita(cnpj: str) -> dict | None:
    """Confere o CNPJ. None = consulta fora do ar (segue, mas fica para conferir de novo)."""
    try:
        d = docs.consultar_cnpj(cnpj)
    except docs.ConsultaIndisponivel:
        return None
    if d is None:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "CNPJ não encontrado na Receita Federal.")
    if not d["ativo"]:
        situacao = (d.get("situacao") or "não ativa").lower()
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, f"Este CNPJ está com situação {situacao} na Receita Federal. Só aceitamos CNPJ ativo.")
    return d


@router.get("/cadastro/cnpj/{cnpj}", response_model=CnpjOut)
def ver_cnpj(cnpj: str, request: Request):
    cnpj = docs.so_digitos(cnpj)
    if not docs.cnpj_valido(cnpj):
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "CNPJ inválido: confira os números.")
    _freio(limite_consulta, request)
    d = _cnpj_na_receita(cnpj)
    if d is None:
        raise HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, "A consulta da Receita não respondeu agora. Pode seguir: conferimos de novo depois.")
    return CnpjOut(**{k: str(d.get(k) or "") for k in CnpjOut.model_fields})


@router.get("/cadastro/cep/{cep}", response_model=CepOut)
def ver_cep(cep: str, request: Request):
    cep = docs.so_digitos(cep)
    if len(cep) != 8:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "CEP inválido: são 8 números.")
    _freio(limite_consulta, request)
    try:
        d = docs.consultar_cep(cep)
    except docs.ConsultaIndisponivel:
        raise HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, "A busca de CEP não respondeu. Preencha o endereço à mão.")
    if d is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "CEP não encontrado. Confira ou preencha o endereço à mão.")
    return CepOut(**d)


@router.post("/cadastro", response_model=TokenOut, status_code=status.HTTP_201_CREATED)
def criar_conta(dados: CadastroIn, request: Request, db: Session = Depends(get_db)):
    _freio(limite_cadastro, request)
    email = dados.email.lower()
    if db.scalar(select(Usuario.id).where(Usuario.email == email)):
        raise HTTPException(status.HTTP_409_CONFLICT, "Já existe uma conta com este e-mail. Entre com ele ou use outro.")
    if db.scalar(select(DadosClinica.clinica_id).where(DadosClinica.documento == dados.documento)):
        doc = "CPF" if dados.tipo_pessoa == "fisica" else "CNPJ"
        raise HTTPException(status.HTTP_409_CONFLICT, f"Já existe uma conta com este {doc}. Fale com o suporte se for o seu.")

    razao = None
    if dados.tipo_pessoa == "juridica":
        receita = _cnpj_na_receita(dados.documento)
        situacao_doc = "verificado" if receita else "digitos_ok"
        razao = (receita or {}).get("razao_social") or None
    else:
        situacao_doc = docs.verificar_cpf(dados.documento)

    c = Clinica(nome=dados.clinica)
    db.add(c)
    db.flush()
    u = Usuario(clinica_id=c.id, nome=dados.dentista, email=email, senha_hash=hash_senha(dados.senha),
                cro=f"CRO-{dados.cro_uf} {dados.cro_numero}")
    db.add(u)
    db.add(DadosClinica(
        clinica_id=c.id, tipo_pessoa=dados.tipo_pessoa, documento=dados.documento, documento_situacao=situacao_doc,
        razao_social=razao, cep=dados.cep, logradouro=dados.logradouro, numero=dados.numero,
        complemento=(dados.complemento or None), bairro=dados.bairro, cidade=dados.cidade, uf=dados.uf,
        email_contato=email, whatsapp=dados.whatsapp, cro_uf=dados.cro_uf, cro_numero=dados.cro_numero,
        cro_situacao="pendente",
    ))
    db.flush()
    # Prova do aceite: qual versão dos Termos e da Política, quando e de qual IP.
    registrar_aceite(db, u, "termos", VERSAO_TERMOS, request)
    registrar_aceite(db, u, "privacidade", VERSAO_PRIVACIDADE, request)
    auditar(db, u, "criar_conta", "clinica", c.id, request)
    db.commit()
    token = criar_token(u.id, c.id, versao_sessao(db, u.id))
    return TokenOut(token=token, nome=u.nome, clinica=c.nome)


def _dados(db: Session, u: Usuario) -> DadosClinica:
    d = db.get(DadosClinica, u.clinica_id)
    if not d:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Este consultório não tem dados de cadastro.")
    return d


@router.get("/clinica/dados", response_model=DadosClinicaOut)
def ver_dados(u: Usuario = Depends(usuario_atual), db: Session = Depends(get_db)):
    d = _dados(db, u)
    out = DadosClinicaOut.model_validate(d)
    out.tem_logo = bool(d.logo_chave)
    return out


@router.post("/clinica/logo", status_code=status.HTTP_204_NO_CONTENT)
async def enviar_logo(request: Request, arquivo: UploadFile = File(...), u: Usuario = Depends(usuario_atual), db: Session = Depends(get_db)):
    d = _dados(db, u)
    conteudo = await arquivo.read(LOGO_MAX + 1)
    if len(conteudo) > LOGO_MAX:
        raise HTTPException(status.HTTP_413_CONTENT_TOO_LARGE, "Logo maior que 2 MB. Diminua a imagem e tente de novo.")
    tipo = armazenamento.tipo_pelo_conteudo(conteudo)
    if tipo not in TIPOS_LOGO:
        raise HTTPException(status.HTTP_415_UNSUPPORTED_MEDIA_TYPE, "A logo precisa ser uma imagem JPG, PNG ou WEBP.")
    d.logo_chave, d.logo_tipo = armazenamento.salvar(u.clinica_id, conteudo), tipo
    auditar(db, u, "enviar_logo", "clinica", u.clinica_id, request)
    db.commit()


@router.get("/clinica/logo")
def ver_logo(u: Usuario = Depends(usuario_atual), db: Session = Depends(get_db)):
    d = db.get(DadosClinica, u.clinica_id)
    if not d or not d.logo_chave:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Sem logo.")
    try:
        conteudo = armazenamento.ler(u.clinica_id, d.logo_chave)
    except FileNotFoundError:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Sem logo.")
    return Response(conteudo, media_type=d.logo_tipo or "image/png", headers={"Cache-Control": "no-store"})
