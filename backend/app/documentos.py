"""Validação de CPF, CNPJ, CRO, WhatsApp e CEP, e consultas públicas (CNPJ e CEP).

- CNPJ: dígitos verificadores + consulta à Receita por API pública e gratuita (BrasilAPI; se ela
  falhar, CNPJá aberto). Só aceita CNPJ com situação ATIVA. Se as duas estiverem fora do ar, a conta
  é criada com o CNPJ marcado para conferir de novo (não trava o cadastro por falha de terceiros).
- CPF: não existe API pública gratuita oficial (a Receita só vende pelo Serpro). Conferimos os dígitos
  verificadores; a consulta paga pode entrar depois em `verificar_cpf`.
- CRO: os conselhos regionais não têm API pública oficial. Conferimos UF (27 CROs) e número; a conta
  fica com CRO "pendente" até o suporte conferir no site do CRO (`python -m app.cli cro`).
"""
import re

import httpx

from .schemas import cpf_valido

UFS = (
    "AC", "AL", "AM", "AP", "BA", "CE", "DF", "ES", "GO", "MA", "MG", "MS", "MT", "PA", "PB", "PE", "PI",
    "PR", "RJ", "RN", "RO", "RR", "RS", "SC", "SE", "SP", "TO",
)
DDDS = {
    11, 12, 13, 14, 15, 16, 17, 18, 19, 21, 22, 24, 27, 28, 31, 32, 33, 34, 35, 37, 38, 41, 42, 43, 44, 45, 46,
    47, 48, 49, 51, 53, 54, 55, 61, 62, 63, 64, 65, 66, 67, 68, 69, 71, 73, 74, 75, 77, 79, 81, 82, 83, 84, 85,
    86, 87, 88, 89, 91, 92, 93, 94, 95, 96, 97, 98, 99,
}
TEMPO_LIMITE = 6.0  # segundos por consulta externa


def so_digitos(v: str | None) -> str:
    return re.sub(r"\D", "", v or "")


def cnpj_valido(cnpj: str) -> bool:
    if len(cnpj) != 14 or not cnpj.isdigit() or cnpj == cnpj[0] * 14:
        return False
    for tam in (12, 13):
        pesos = list(range(tam - 7, 1, -1)) + list(range(9, 1, -1))
        soma = sum(int(cnpj[i]) * pesos[i] for i in range(tam))
        dig = 0 if soma % 11 < 2 else 11 - soma % 11
        if dig != int(cnpj[tam]):
            return False
    return True


def documento_valido(tipo: str, doc: str) -> bool:
    return cpf_valido(doc) if tipo == "fisica" else cnpj_valido(doc)


def problema_no_cro(uf: str, numero: str) -> str | None:
    if uf not in UFS:
        return "Escolha o estado (UF) do CRO."
    if not numero.isdigit() or not 1 <= len(numero) <= 7 or int(numero) == 0:
        return "O número do CRO tem só números (até 7)."
    return None


def problema_no_whatsapp(tel: str) -> str | None:
    if len(tel) not in (10, 11) or int(tel[:2]) not in DDDS:
        return "WhatsApp inválido: use DDD + número, ex.: (91) 98888-7777."
    if len(tel) == 11 and tel[2] != "9":
        return "Celular com 11 dígitos começa com 9 depois do DDD."
    return None


# ---------- Consultas externas ----------


class ConsultaIndisponivel(Exception):
    """A consulta pública não respondeu (fora do ar, lenta, limite de uso)."""


def _get(url: str) -> httpx.Response:
    try:
        return httpx.get(url, timeout=TEMPO_LIMITE, headers={"Accept": "application/json", "User-Agent": "DentFlow"})
    except httpx.HTTPError as e:
        raise ConsultaIndisponivel(str(e)) from e


def _de_brasilapi(d: dict) -> dict:
    rua = " ".join(x for x in (d.get("descricao_tipo_de_logradouro"), d.get("logradouro")) if x).strip()
    return {
        "ativo": str(d.get("situacao_cadastral")) == "2" or str(d.get("descricao_situacao_cadastral", "")).upper() == "ATIVA",
        "situacao": str(d.get("descricao_situacao_cadastral") or "").capitalize(),
        "razao_social": d.get("razao_social") or "", "nome_fantasia": d.get("nome_fantasia") or "",
        "cep": so_digitos(str(d.get("cep") or "")), "logradouro": rua.title(), "numero": d.get("numero") or "",
        "complemento": d.get("complemento") or "", "bairro": (d.get("bairro") or "").title(),
        "cidade": (d.get("municipio") or "").title(), "uf": (d.get("uf") or "").upper(),
    }


def _de_cnpja(d: dict) -> dict:
    st, end = d.get("status") or {}, d.get("address") or {}
    return {
        "ativo": st.get("code") == "ACTIVE" or str(st.get("id")) == "2",
        "situacao": st.get("label") or st.get("text") or "",
        "razao_social": (d.get("company") or {}).get("legalName") or (d.get("company") or {}).get("name") or "",
        "nome_fantasia": d.get("tradeName") or d.get("alias") or "",
        "cep": so_digitos(end.get("postalCode") or end.get("zip") or ""), "logradouro": end.get("street") or "",
        "numero": end.get("number") or "", "complemento": end.get("details") or "", "bairro": end.get("district") or "",
        "cidade": end.get("city") or "", "uf": (end.get("state") or "").upper(),
    }


def consultar_cnpj(cnpj: str) -> dict | None:
    """Dados do CNPJ na Receita. None = não existe. ConsultaIndisponivel = nenhuma fonte respondeu."""
    fontes = (
        (f"https://brasilapi.com.br/api/cnpj/v1/{cnpj}", _de_brasilapi),
        (f"https://api.cnpja.com/v2/establishments/{cnpj}", _de_cnpja),
    )
    for url, traduz in fontes:
        try:
            r = _get(url)
        except ConsultaIndisponivel:
            continue
        if r.status_code == 404:
            return None
        if r.status_code == 200:
            try:
                return traduz(r.json())
            except (ValueError, AttributeError):
                continue
    raise ConsultaIndisponivel("nenhuma fonte de CNPJ respondeu")


def consultar_cep(cep: str) -> dict | None:
    """Endereço do CEP (BrasilAPI, que já consulta Correios e outras bases). None = não existe."""
    r = _get(f"https://brasilapi.com.br/api/cep/v1/{cep}")
    if r.status_code == 404:
        return None
    if r.status_code != 200:
        raise ConsultaIndisponivel(f"CEP: {r.status_code}")
    d = r.json()
    return {"cep": cep, "logradouro": d.get("street") or "", "bairro": d.get("neighborhood") or "",
            "cidade": d.get("city") or "", "uf": (d.get("state") or "").upper()}


def verificar_cpf(cpf: str) -> str:
    """Situação do CPF. Hoje só os dígitos (sem API gratuita). Para consultar na Receita, plugar aqui
    a API Consulta CPF do Serpro (~R$ 0,63 por consulta) ou um agregador, com a chave no Render."""
    return "digitos_ok"
