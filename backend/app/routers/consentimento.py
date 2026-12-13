"""Assinatura do paciente (na evolução e no TCLE) e Termo de Consentimento Livre e Esclarecido.

A assinatura é desenhada na tela (dedo ou caneta, no tablet/celular) e vira um PNG guardado no
armazenamento privado do consultório (o mesmo dos anexos: bucket privado em produção). Junto ficam
as evidências: data/hora, IP, aparelho, quem colheu, a declaração confirmada e o SHA-256 do conteúdo
assinado. Não é assinatura digital qualificada (ICP-Brasil): é registro de apoio para o modelo
híbrido, em que a evolução e o termo assinados são impressos e arquivados.

Nada aqui se edita nem se apaga: documento assinado não muda; para mudar um termo, gera-se uma nova
versão, e a anterior continua no prontuário.
"""
import base64
import binascii
import hashlib
import json
import re
from datetime import date, datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, Query, Request, status
from fastapi.responses import Response
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from .. import armazenamento
from ..config import settings
from ..db import get_db
from ..deps import auditar, usuario_atual
from ..models import AssinaturaPaciente, Clinica, Evolucao, ModeloTermo, Orcamento, Paciente, TermoConsentimento, Usuario
from ..schemas import AssinaturaIn, AssinaturaOut, ModeloTermoIn, ModeloTermoOut, TermoIn, TermoOut, TermoPrevia
from ..security import ip_cliente
from .pacientes import _do_consultorio

router = APIRouter(tags=["assinatura do paciente e TCLE"])

IMAGEM_MAX = 250 * 1024  # um traço de assinatura em PNG fica bem abaixo disso
LADO_MAX = 4000  # px

DECLARACAO = {
    "evolucao": "Confirmo que o procedimento descrito nesta anotação foi realizado em mim (ou no paciente pelo qual sou responsável).",
    "termo": "Li (ou me foi lido) este termo, tirei minhas dúvidas e concordo livremente com o tratamento proposto.",
}

# ---------- Modelo do TCLE ----------

CAMPOS = {
    "paciente": "Nome do paciente",
    "cpf": "CPF do paciente",
    "nascimento": "Data de nascimento",
    "responsavel": "Responsável legal (menor ou incapaz)",
    "dentista": "Nome do dentista que gera o termo",
    "cro": "CRO do dentista",
    "consultorio": "Nome do consultório",
    "data": "Data de hoje",
    "tratamentos": "Lista de procedimentos do orçamento escolhido",
    "valor_total": "Valor total do orçamento escolhido",
}

TITULO_PADRAO = "Termo de Consentimento Livre e Esclarecido"

TEXTO_PADRAO = """Eu, {{paciente}}, CPF {{cpf}}, nascido(a) em {{nascimento}}, ou meu responsável legal {{responsavel}}, declaro que fui informado(a) pelo(a) cirurgião(ã)-dentista {{dentista}} ({{cro}}), do {{consultorio}}, de forma clara e em linguagem que entendi, sobre o diagnóstico e o plano de tratamento abaixo:

{{tratamentos}}

Valor total previsto: {{valor_total}}.

1. Objetivo e benefícios. Recebi explicação sobre o objetivo de cada procedimento, os benefícios esperados e o tempo aproximado de tratamento.

2. Riscos e desconfortos. Fui informado(a) de que todo procedimento odontológico tem riscos, como dor, sensibilidade, inchaço, sangramento, reação ao anestésico, infecção e necessidade de retratamento, e de que o resultado depende também da resposta do meu organismo. A odontologia não é ciência exata e o resultado não pode ser garantido.

3. Alternativas. Foram apresentadas as alternativas de tratamento, inclusive a de não tratar, com suas consequências.

4. Minha colaboração. Comprometo-me a informar corretamente minha saúde e medicamentos em uso, seguir as orientações, comparecer às consultas e manter a higiene bucal. A falta de colaboração pode prejudicar o resultado.

5. Mudanças no plano. Se durante o tratamento for necessário mudar o plano, isso será explicado e combinado comigo antes.

6. Documentação e dados pessoais. Autorizo o registro do tratamento no prontuário, com fotografias e exames, para fins clínicos. Meus dados de saúde são tratados de forma sigilosa, conforme a LGPD (Lei 13.709/2018) e o Código de Ética Odontológica.

7. Liberdade de escolha. Tive oportunidade de fazer perguntas, que foram respondidas. Posso revogar este consentimento a qualquer momento, sem prejuízo do atendimento de urgência.

Declaro que li (ou me foi lido) e compreendi este termo, e concordo livremente com o tratamento proposto.

{{consultorio}}, {{data}}."""

_CAMPO = re.compile(r"\{\{\s*([a-z_]+)\s*\}\}")
LINHA = "____________________"


def _modelo(db: Session, clinica_id: int) -> ModeloTermo | None:
    return db.get(ModeloTermo, clinica_id)


def _modelo_out(m: ModeloTermo | None) -> ModeloTermoOut:
    return ModeloTermoOut(
        titulo=m.titulo if m else TITULO_PADRAO, texto=m.texto if m else TEXTO_PADRAO, padrao=m is None,
        titulo_padrao=TITULO_PADRAO, texto_padrao=TEXTO_PADRAO, campos=CAMPOS, atualizado_em=m.atualizado_em if m else None,
    )


@router.get("/termos/modelo", response_model=ModeloTermoOut)
def ver_modelo(u: Usuario = Depends(usuario_atual), db: Session = Depends(get_db)):
    return _modelo_out(_modelo(db, u.clinica_id))


@router.put("/termos/modelo", response_model=ModeloTermoOut)
def salvar_modelo(dados: ModeloTermoIn, request: Request, u: Usuario = Depends(usuario_atual), db: Session = Depends(get_db)):
    """Personaliza o modelo do consultório. Termos já gerados não mudam (guardam o texto da época)."""
    m = _modelo(db, u.clinica_id)
    if not m:
        m = ModeloTermo(clinica_id=u.clinica_id)
        db.add(m)
    m.titulo, m.texto, m.atualizado_por = dados.titulo.strip(), dados.texto.strip(), u.id
    auditar(db, u, "editar", "modelo_termo", None, request)
    db.commit()
    db.refresh(m)
    return _modelo_out(m)


def _reais(centavos: int) -> str:
    inteiro, cent = divmod(abs(centavos), 100)
    return f"{'-' if centavos < 0 else ''}R$ {inteiro:,}".replace(",", ".") + f",{cent:02d}"


def _data_br(d: date) -> str:
    return d.strftime("%d/%m/%Y")


def _orcamento_do_paciente(db: Session, u: Usuario, paciente_id: int, orcamento_id: int | None) -> Orcamento | None:
    if orcamento_id is None:
        return None
    o = db.get(Orcamento, orcamento_id)
    if not o or o.clinica_id != u.clinica_id or o.paciente_id != paciente_id:
        raise HTTPException(422, "O orçamento escolhido não é deste paciente.")
    return o


def _sugerir_orcamento(db: Session, paciente_id: int) -> Orcamento | None:
    """O plano de tratamento mais provável: o último aprovado; senão, o último em aberto."""
    for st in ("aprovado", "aberto"):
        o = db.scalar(
            select(Orcamento).where(Orcamento.paciente_id == paciente_id, Orcamento.status == st).order_by(Orcamento.criado_em.desc(), Orcamento.id.desc())
        )
        if o:
            return o
    return None


def _valores(db: Session, u: Usuario, p: Paciente, o: Orcamento | None) -> dict[str, str]:
    clinica = db.get(Clinica, u.clinica_id)
    if o:
        linhas = []
        for i in o.itens:
            extra = []
            if i.dente:
                extra.append(f"dente {i.dente}")
            if i.faces:
                extra.append(f"faces {i.faces}")
            qtd = f"{i.quantidade}x " if i.quantidade > 1 else ""
            linhas.append(f"- {qtd}{i.descricao}" + (f" ({', '.join(extra)})" if extra else ""))
        tratamentos = "\n".join(linhas)
        total = _reais(sum(i.valor * i.quantidade for i in o.itens) - o.desconto)
    else:
        tratamentos = f"- {LINHA}\n- {LINHA}"
        total = LINHA
    cpf = f"{p.cpf[:3]}.{p.cpf[3:6]}.{p.cpf[6:9]}-{p.cpf[9:]}" if p.cpf and len(p.cpf) == 11 else (p.cpf or LINHA)
    return {
        "paciente": p.nome,
        "cpf": cpf,
        "nascimento": _data_br(p.nascimento) if p.nascimento else LINHA,
        "responsavel": p.responsavel or "(não se aplica)",
        "dentista": u.nome,
        "cro": u.cro or "CRO " + LINHA,
        "consultorio": clinica.nome if clinica else "consultório",
        "data": _data_br(date.today()),
        "tratamentos": tratamentos,
        "valor_total": total,
    }


def preencher(texto: str, valores: dict[str, str]) -> str:
    """Troca cada {{campo}} conhecido pelo valor; campo desconhecido fica como está (a dentista vê e corrige)."""
    return _CAMPO.sub(lambda m: valores.get(m.group(1), m.group(0)), texto)


# ---------- Termos do paciente ----------


def _termo(db: Session, u: Usuario, termo_id: int) -> TermoConsentimento:
    t = db.get(TermoConsentimento, termo_id)
    if not t or t.clinica_id != u.clinica_id:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Termo não encontrado.")
    return t


def _usuarios(db: Session, u: Usuario) -> dict[int, Usuario]:
    return {x.id: x for x in db.scalars(select(Usuario).where(Usuario.clinica_id == u.clinica_id))}


def _assinaturas(db: Session, clinica_id: int, documento: str, ids: list[int]) -> dict[int, AssinaturaPaciente]:
    if not ids:
        return {}
    q = select(AssinaturaPaciente).where(
        AssinaturaPaciente.clinica_id == clinica_id, AssinaturaPaciente.documento == documento, AssinaturaPaciente.documento_id.in_(ids)
    )
    return {a.documento_id: a for a in db.scalars(q)}


def _momento(d: datetime) -> str:
    # SQLite devolve sem fuso, Postgres com: normaliza para o hash dar igual nos dois.
    return (d.replace(tzinfo=timezone.utc) if d.tzinfo is None else d.astimezone(timezone.utc)).isoformat()


def hash_evolucao(e: Evolucao) -> str:
    conteudo = {"documento": "evolucao", "id": e.id, "paciente_id": e.paciente_id, "autor_id": e.usuario_id,
                "texto": e.texto, "dentes": e.dentes or "", "retifica_id": e.retifica_id, "criado_em": _momento(e.criado_em)}
    return hashlib.sha256(json.dumps(conteudo, sort_keys=True, ensure_ascii=False).encode()).hexdigest()


def hash_termo(t: TermoConsentimento) -> str:
    conteudo = {"documento": "termo", "id": t.id, "paciente_id": t.paciente_id, "versao": t.versao, "autor_id": t.usuario_id,
                "titulo": t.titulo, "texto": t.texto, "orcamento_id": t.orcamento_id, "criado_em": _momento(t.criado_em)}
    return hashlib.sha256(json.dumps(conteudo, sort_keys=True, ensure_ascii=False).encode()).hexdigest()


def assinatura_out(a: AssinaturaPaciente | None, hash_atual: str, usuarios: dict[int, Usuario]) -> AssinaturaOut | None:
    if not a:
        return None
    autor = usuarios.get(a.registrado_por)
    return AssinaturaOut(
        id=a.id, assinante=a.assinante, nome_assinante=a.nome_assinante, declaracao=a.declaracao, assinado_em=a.criado_em,
        registrado_por=autor.nome if autor else "?", ip=a.ip, aparelho=a.aparelho, hash_conteudo=a.hash_conteudo,
        hash_imagem=a.hash_imagem, integro=a.hash_conteudo == hash_atual,
    )


def _termo_out(t: TermoConsentimento, usuarios: dict[int, Usuario], a: AssinaturaPaciente | None, substituido_por: int | None) -> TermoOut:
    autor = usuarios.get(t.usuario_id)
    return TermoOut(
        id=t.id, paciente_id=t.paciente_id, orcamento_id=t.orcamento_id, versao=t.versao, substitui_id=t.substitui_id,
        substituido_por=substituido_por, titulo=t.titulo, texto=t.texto, autor=autor.nome if autor else "?",
        autor_cro=autor.cro if autor else None, criado_em=t.criado_em, assinatura=assinatura_out(a, hash_termo(t), usuarios),
    )


@router.get("/pacientes/{paciente_id}/termos/previa", response_model=TermoPrevia)
def previa_termo(
    paciente_id: int, orcamento_id: int | None = Query(None), u: Usuario = Depends(usuario_atual), db: Session = Depends(get_db),
):
    """O modelo do consultório preenchido com os dados do paciente e do plano de tratamento.
    Sem orçamento informado, usa o último aprovado (ou o último em aberto)."""
    p = _do_consultorio(db, u, paciente_id)
    o = _orcamento_do_paciente(db, u, paciente_id, orcamento_id) if orcamento_id else _sugerir_orcamento(db, paciente_id)
    m = _modelo(db, u.clinica_id)
    valores = _valores(db, u, p, o)
    return TermoPrevia(titulo=preencher(m.titulo if m else TITULO_PADRAO, valores), texto=preencher(m.texto if m else TEXTO_PADRAO, valores),
                       orcamento_id=o.id if o else None)


@router.get("/pacientes/{paciente_id}/termos", response_model=list[TermoOut])
def listar_termos(paciente_id: int, request: Request, u: Usuario = Depends(usuario_atual), db: Session = Depends(get_db)):
    _do_consultorio(db, u, paciente_id)
    termos = list(db.scalars(select(TermoConsentimento).where(TermoConsentimento.paciente_id == paciente_id)
                             .order_by(TermoConsentimento.criado_em.desc(), TermoConsentimento.id.desc())))
    assinaturas = _assinaturas(db, u.clinica_id, "termo", [t.id for t in termos])
    substituidos = {t.substitui_id: t.id for t in termos if t.substitui_id}
    usuarios = _usuarios(db, u)
    auditar(db, u, "ver", "termos", paciente_id, request)
    db.commit()
    return [_termo_out(t, usuarios, assinaturas.get(t.id), substituidos.get(t.id)) for t in termos]


@router.post("/pacientes/{paciente_id}/termos", response_model=TermoOut, status_code=status.HTTP_201_CREATED)
def criar_termo(paciente_id: int, dados: TermoIn, request: Request, u: Usuario = Depends(usuario_atual), db: Session = Depends(get_db)):
    """Gera o termo com o texto revisado. A partir daqui o texto não muda: para corrigir, gere uma nova versão."""
    _do_consultorio(db, u, paciente_id)
    _orcamento_do_paciente(db, u, paciente_id, dados.orcamento_id)
    versao = 1
    if dados.substitui_id:
        anterior = db.get(TermoConsentimento, dados.substitui_id)
        if not anterior or anterior.clinica_id != u.clinica_id or anterior.paciente_id != paciente_id:
            raise HTTPException(422, "O termo a substituir não é deste paciente.")
        if db.scalar(select(TermoConsentimento.id).where(TermoConsentimento.substitui_id == anterior.id)):
            raise HTTPException(409, "Esse termo já foi substituído. Gere a nova versão a partir da mais recente.")
        versao = anterior.versao + 1
    t = TermoConsentimento(
        clinica_id=u.clinica_id, paciente_id=paciente_id, orcamento_id=dados.orcamento_id, substitui_id=dados.substitui_id,
        versao=versao, titulo=dados.titulo.strip(), texto=dados.texto.strip(), usuario_id=u.id,
    )
    db.add(t)
    db.flush()
    auditar(db, u, "criar", "termo", t.id, request)
    db.commit()
    db.refresh(t)
    return _termo_out(t, _usuarios(db, u), None, None)


@router.get("/termos/{termo_id}", response_model=TermoOut)
def ver_termo(termo_id: int, request: Request, u: Usuario = Depends(usuario_atual), db: Session = Depends(get_db)):
    t = _termo(db, u, termo_id)
    a = _assinaturas(db, u.clinica_id, "termo", [t.id]).get(t.id)
    substituido_por = db.scalar(select(TermoConsentimento.id).where(TermoConsentimento.substitui_id == t.id))
    auditar(db, u, "ver", "termo", t.id, request)
    db.commit()
    return _termo_out(t, _usuarios(db, u), a, substituido_por)


# ---------- Colher a assinatura ----------


def _png(dados_url: str) -> bytes:
    prefixo = "data:image/png;base64,"
    if not dados_url.startswith(prefixo):
        raise HTTPException(422, "A assinatura deve chegar como imagem PNG.")
    try:
        png = base64.b64decode(dados_url[len(prefixo):], validate=True)
    except (binascii.Error, ValueError):
        raise HTTPException(422, "Imagem da assinatura inválida.")
    if len(png) > IMAGEM_MAX:
        raise HTTPException(413, "Imagem da assinatura grande demais.")
    # Confere pelo conteúdo: assinatura PNG + cabeçalho IHDR com largura/altura plausíveis.
    if armazenamento.tipo_pelo_conteudo(png) != "image/png" or png[12:16] != b"IHDR":
        raise HTTPException(422, "A assinatura deve chegar como imagem PNG.")
    largura, altura = int.from_bytes(png[16:20], "big"), int.from_bytes(png[20:24], "big")
    if not (20 <= largura <= LADO_MAX and 20 <= altura <= LADO_MAX):
        raise HTTPException(422, "Imagem da assinatura com tamanho inválido.")
    return png


def _registrar(
    db: Session, u: Usuario, request: Request, *, documento: str, documento_id: int, paciente_id: int, hash_conteudo: str, dados: AssinaturaIn,
) -> AssinaturaPaciente:
    if _assinaturas(db, u.clinica_id, documento, [documento_id]):
        raise HTTPException(409, "Este documento já foi assinado. Assinatura não se refaz: registre um novo documento se precisar.")
    png = _png(dados.imagem)
    a = AssinaturaPaciente(
        clinica_id=u.clinica_id, paciente_id=paciente_id, documento=documento, documento_id=documento_id,
        assinante=dados.assinante, nome_assinante=dados.nome_assinante, declaracao=DECLARACAO[documento],
        chave_imagem=armazenamento.salvar(u.clinica_id, png), hash_conteudo=hash_conteudo, hash_imagem=hashlib.sha256(png).hexdigest(),
        ip=ip_cliente(request, settings().atras_de_proxy)[:45], aparelho=(request.headers.get("user-agent") or "")[:300] or None,
        registrado_por=u.id,
    )
    db.add(a)
    try:
        db.flush()
    except IntegrityError:  # duas assinaturas ao mesmo tempo no mesmo documento
        db.rollback()
        raise HTTPException(409, "Este documento já foi assinado.")
    auditar(db, u, "assinar", documento, documento_id, request)
    db.commit()
    db.refresh(a)
    return a


@router.post("/evolucoes/{evolucao_id}/assinatura", response_model=AssinaturaOut, status_code=status.HTTP_201_CREATED)
def assinar_evolucao(evolucao_id: int, dados: AssinaturaIn, request: Request, u: Usuario = Depends(usuario_atual), db: Session = Depends(get_db)):
    """O paciente assina a anotação do procedimento feito (registro de apoio; ver o topo do arquivo)."""
    e = db.get(Evolucao, evolucao_id)
    if not e or e.clinica_id != u.clinica_id:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Anotação não encontrada.")
    h = hash_evolucao(e)
    a = _registrar(db, u, request, documento="evolucao", documento_id=e.id, paciente_id=e.paciente_id, hash_conteudo=h, dados=dados)
    return assinatura_out(a, h, _usuarios(db, u))


@router.post("/termos/{termo_id}/assinatura", response_model=AssinaturaOut, status_code=status.HTTP_201_CREATED)
def assinar_termo(termo_id: int, dados: AssinaturaIn, request: Request, u: Usuario = Depends(usuario_atual), db: Session = Depends(get_db)):
    t = _termo(db, u, termo_id)
    if db.scalar(select(TermoConsentimento.id).where(TermoConsentimento.substitui_id == t.id)):
        raise HTTPException(409, "Este termo foi substituído por uma versão mais nova. Colha a assinatura na versão atual.")
    h = hash_termo(t)
    a = _registrar(db, u, request, documento="termo", documento_id=t.id, paciente_id=t.paciente_id, hash_conteudo=h, dados=dados)
    return assinatura_out(a, h, _usuarios(db, u))


@router.get("/assinaturas/{assinatura_id}/imagem")
def imagem_assinatura(assinatura_id: int, request: Request, u: Usuario = Depends(usuario_atual), db: Session = Depends(get_db)):
    a = db.get(AssinaturaPaciente, assinatura_id)
    if not a or a.clinica_id != u.clinica_id:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Assinatura não encontrada.")
    try:
        png = armazenamento.ler(a.clinica_id, a.chave_imagem)
    except FileNotFoundError:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Imagem da assinatura não encontrada no armazenamento.")
    auditar(db, u, "abrir", "assinatura", a.id, request)
    db.commit()
    return Response(png, media_type="image/png", headers={"Content-Disposition": "inline", "Cache-Control": "no-store"})
