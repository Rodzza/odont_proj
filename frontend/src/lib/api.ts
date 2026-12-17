/**
 * Cliente da API. O token expira no servidor (12 h).
 *
 * A sessão fica no sessionStorage, que é de cada aba: abrir o link do sistema
 * numa aba nova (ou noutro aparelho) sempre cai na tela de login. Fechar a aba
 * encerra a sessão naquele lugar. Nada da sessão vai na URL.
 */
const BASE = (import.meta.env.VITE_API_URL as string | undefined)?.replace(/\/$/, '') ?? '/api';
const KEY = 'odonto.sessao';

export interface Sessao {
  token: string;
  nome: string;
  clinica: string;
  /** dentista | secretaria. Secretária não vê o prontuário clínico (o servidor também bloqueia). */
  papel?: string;
}

// Versões antigas guardavam a sessão no localStorage (compartilhado por todas as
// abas e mantido depois de fechar o navegador). Apaga o que tiver sobrado.
try {
  localStorage.removeItem(KEY);
} catch {
  /* sem armazenamento */
}

export const lerSessao = (): Sessao | null => {
  try {
    const s = sessionStorage.getItem(KEY);
    return s ? (JSON.parse(s) as Sessao) : null;
  } catch {
    return null;
  }
};
export const salvarSessao = (s: Sessao | null) => {
  try {
    if (s) sessionStorage.setItem(KEY, JSON.stringify(s));
    else sessionStorage.removeItem(KEY);
  } catch {
    /* sem armazenamento: sessão só na memória */
  }
};

export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

let aoExpirar: () => void = () => {};
export const quandoSessaoExpirar = (f: () => void) => {
  aoExpirar = f;
};

function mensagem(corpo: unknown, status: number): string {
  const d = (corpo as { detail?: unknown })?.detail;
  if (typeof d === 'string') return d;
  if (Array.isArray(d) && d[0]?.msg) return String(d[0].msg).replace(/^Value error, /, '');
  if (status >= 500) return 'O servidor não respondeu. Tente de novo em instantes.';
  return 'Não deu certo. Confira os dados e tente de novo.';
}

export async function api<T>(caminho: string, opcoes: { method?: string; body?: unknown } = {}): Promise<T> {
  const sessao = lerSessao();
  let r: Response;
  try {
    r = await fetch(`${BASE}${caminho}`, {
      method: opcoes.method ?? 'GET',
      headers: { 'Content-Type': 'application/json', ...(sessao ? { Authorization: `Bearer ${sessao.token}` } : {}) },
      body: opcoes.body === undefined ? undefined : JSON.stringify(opcoes.body),
    });
  } catch {
    throw new ApiError(0, 'Sem conexão com o servidor. Confira a internet.');
  }
  const corpo = r.status === 204 ? null : await r.json().catch(() => null);
  if (r.status === 401 && sessao) {
    salvarSessao(null);
    aoExpirar();
  }
  if (!r.ok) throw new ApiError(r.status, mensagem(corpo, r.status));
  return corpo as T;
}

/**
 * O servidor (Render) hiberna sem uso e leva até ~1 minuto para acordar.
 * Resolve true quando ele responder (qualquer resposta da aplicação) e false ao
 * desistir (limite ou `sinal` abortado). 502/503/504 = ainda acordando: tenta de novo.
 */
export async function esperarServidor(limiteMs = 90_000, sinal?: AbortSignal): Promise<boolean> {
  const fim = Date.now() + limiteMs;
  while (Date.now() < fim && !sinal?.aborted) {
    const ctrl = new AbortController();
    const parar = () => ctrl.abort();
    sinal?.addEventListener('abort', parar);
    const t = setTimeout(parar, 25_000);
    try {
      const r = await fetch(`${BASE}/health`, { signal: ctrl.signal, cache: 'no-store' });
      if (r.status < 502 || r.status > 504) return true;
    } catch {
      /* sem resposta ainda */
    } finally {
      clearTimeout(t);
      sinal?.removeEventListener('abort', parar);
    }
    if (sinal?.aborted) break;
    await new Promise((ok) => setTimeout(ok, 2_000));
  }
  return false;
}

/** Logo da clínica como endereço local (blob). null = sem logo. */
export async function lerLogo(): Promise<string | null> {
  const sessao = lerSessao();
  if (!sessao) return null;
  const r = await fetch(`${BASE}/clinica/logo`, { headers: { Authorization: `Bearer ${sessao.token}` } });
  if (!r.ok) return null;
  return URL.createObjectURL(await r.blob());
}

// Tipos da API
export type Status = 'agendada' | 'confirmada' | 'atendida' | 'faltou' | 'cancelada';

export interface PacienteResumo {
  id: number;
  nome: string;
  telefone: string | null;
  nascimento: string | null;
  arquivado: boolean;
}
export interface Paciente extends PacienteResumo {
  cpf: string | null;
  email: string | null;
  endereco: string | null;
  responsavel: string | null;
  observacoes: string | null;
}
export type PacienteIn = Omit<Paciente, 'id' | 'arquivado'>;

export interface Consulta {
  id: number;
  paciente_id: number;
  paciente_nome: string;
  paciente_telefone: string | null;
  inicio: string;
  duracao_min: number;
  procedimento: string | null;
  status: Status;
  observacoes: string | null;
}
export interface ConsultaIn {
  paciente_id: number;
  inicio: string;
  duracao_min: number;
  procedimento: string | null;
  status: Status;
  observacoes: string | null;
}

// Financeiro (centavos)
export interface Procedimento {
  id: number;
  nome: string;
  valor: number;
  ativo: boolean;
  sugere: string | null;
}
export interface ItemOrcamento {
  id?: number;
  descricao: string;
  dente: number | null;
  faces: string | null;
  valor: number;
  quantidade: number;
  feito?: boolean;
}
export interface Parcela {
  id: number;
  orcamento_id: number;
  paciente_id: number;
  numero: number;
  vencimento: string;
  valor: number;
  pago_em: string | null;
  forma: string | null;
  cancelada: boolean;
}
export type StatusOrcamento = 'aberto' | 'aprovado' | 'recusado' | 'cancelado';
export interface Orcamento {
  id: number;
  origem_id: number | null;
  paciente_id: number;
  status: StatusOrcamento;
  itens: ItemOrcamento[];
  subtotal: number;
  desconto: number;
  total: number;
  pago: number;
  observacoes: string | null;
  autor: string;
  criado_em: string;
  aprovado_em: string | null;
  parcelas: Parcela[];
}
export interface ContaReceber extends Parcela {
  paciente_nome: string;
  paciente_telefone: string | null;
  total_parcelas: number;
}
export interface ResumoFinanceiro {
  recebido_periodo: number;
  a_receber: number;
  atrasado: number;
  por_forma: Record<string, number>;
  contas: ContaReceber[];
}
export interface Tratamento {
  id: number;
  orcamento_id: number | null;
  descricao: string;
  dente: number | null;
  faces: string | null;
  dentista: string;
  feito: boolean;
  feito_em: string | null;
  criado_em: string;
}

// Gestão: painel do mês, despesas, materiais (centavos)
export type CategoriaDespesa = 'aluguel' | 'pessoal' | 'material' | 'laboratorio' | 'contas' | 'impostos' | 'equipamento' | 'marketing' | 'outros';
export interface Despesa {
  id: number;
  descricao: string;
  categoria: CategoriaDespesa;
  valor: number;
  data: string;
  recorrente: boolean;
  encerrada_em: string | null;
}
export type DespesaIn = Omit<Despesa, 'id' | 'encerrada_em'>;
export interface Material {
  id: number;
  nome: string;
  unidade: string;
  custo: number;
  estoque: number;
  estoque_minimo: number;
  ativo: boolean;
}
export interface FichaItem {
  material_id: number;
  quantidade: number;
  nome: string;
  unidade: string;
  custo: number;
}
export type OrigemValor = 'definido' | 'tabela' | 'orcamento' | 'sem_preco';
export interface ValorConsulta {
  consulta_id: number;
  procedimento_id: number | null;
  valor: number;
  origem: OrigemValor;
  pago_em: string | null;
  forma: string | null;
}
export interface ConsultaPainel {
  id: number;
  inicio: string;
  paciente_nome: string;
  procedimento: string | null;
  status: Status;
  valor: number;
  origem: OrigemValor;
  custo_material: number;
  pago_em: string | null;
}
export interface MaterialComprar {
  material_id: number;
  nome: string;
  unidade: string;
  estoque: number;
  estoque_minimo: number;
  consumo_previsto: number;
  comprar: number;
  custo_estimado: number;
}
export interface PrecoViavel {
  procedimento_id: number;
  nome: string;
  valor: number;
  custo_material: number;
  custo_fixo: number;
  minimo: number;
  sugerido: number;
  margem_atual: number | null;
  tem_ficha: boolean;
}
export interface PainelMes {
  mes: string;
  recebido: number;
  recebido_parcelas: number;
  recebido_consultas: number;
  a_receber_parcelas: number;
  a_receber_consultas: number;
  previsao: number;
  pode_entrar: number;
  despesas: number;
  despesas_fixas: number;
  despesas_por_categoria: Record<string, number>;
  saldo_previsto: number;
  material_previsto: number;
  atendimentos_base: number;
  margem: number;
  consultas: ConsultaPainel[];
  comprar: MaterialComprar[];
  precos: PrecoViavel[];
}
// IA (Claude)
export type CorTriagem = 'verde' | 'amarelo' | 'laranja' | 'vermelho';
export interface Triagem {
  cor: CorTriagem;
  prazo: string;
  motivo: string;
  sinais_de_alerta: string[];
  orientacao_paciente: string;
}
export interface LeituraAnexo {
  tipo_documento: string;
  resumo: string;
  achados: string[];
  texto_extraido: string;
  pontos_para_conferir: string[];
  qualidade: 'boa' | 'regular' | 'ruim';
}
export interface AnaliseIA<T = unknown> {
  id: number;
  tipo: 'triagem' | 'anexo' | 'resumo';
  anexo_id: number | null;
  entrada: string | null;
  resultado: T;
  modelo: string;
  criado_em: string;
}
export interface FonteIA {
  id: string;
  titulo: string;
  texto: string;
}
export interface ResumoIA {
  resumo: string;
  alertas: string[];
  pendencias: string[];
  historico: string[];
  fontes: string[];
  fontes_detalhe: FonteIA[];
}
export interface RespostaChatIA {
  resposta: string;
  fontes: string[];
  sem_informacao: boolean;
  fontes_detalhe: FonteIA[];
}
export interface MensagemIA {
  papel: 'user' | 'assistant';
  texto: string;
}

/** Histórico que vai para a IA: só as últimas trocas (o servidor aceita até 30 mensagens de até 4000 letras). */
export const historicoParaIA = (msgs: MensagemIA[]): MensagemIA[] =>
  msgs.slice(-12).map(({ papel, texto }) => ({ papel, texto: texto.slice(0, 4000) }));
/** GET /ia/status. `indexados` = registros do consultório na busca (null = busca indisponível no banco). */
export interface StatusIA {
  ativa: boolean;
  busca: boolean;
  indexados: number | null;
}
export interface BuscaIA {
  resposta: string;
  sem_informacao: boolean;
  pacientes: { paciente_id: number; nome: string; motivo: string; fontes: string[] }[];
  trechos: { id: string; paciente_id: number; paciente_nome: string; origem: string; texto: string; similaridade: number }[];
}
