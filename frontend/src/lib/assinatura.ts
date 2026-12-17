/** Assinatura do paciente (evolução e TCLE) e termos de consentimento. */
import { ApiError, lerSessao } from './api';

export interface Assinatura {
  id: number;
  assinante: 'paciente' | 'responsavel';
  nome_assinante: string;
  declaracao: string;
  assinado_em: string;
  registrado_por: string;
  ip: string | null;
  aparelho: string | null;
  hash_conteudo: string;
  hash_imagem: string;
  integro: boolean;
}

export interface Termo {
  id: number;
  paciente_id: number;
  orcamento_id: number | null;
  versao: number;
  substitui_id: number | null;
  substituido_por: number | null;
  titulo: string;
  texto: string;
  autor: string;
  autor_cro: string | null;
  criado_em: string;
  assinatura: Assinatura | null;
}

export interface ModeloTermo {
  titulo: string;
  texto: string;
  padrao: boolean;
  titulo_padrao: string;
  texto_padrao: string;
  campos: Record<string, string>;
  atualizado_em: string | null;
}

/** Mesmo texto que o servidor grava junto da assinatura (app/routers/consentimento.py). */
export const DECLARACAO = {
  evolucao: 'Confirmo que o procedimento descrito nesta anotação foi realizado em mim (ou no paciente pelo qual sou responsável).',
  termo: 'Li (ou me foi lido) este termo, tirei minhas dúvidas e concordo livremente com o tratamento proposto.',
} as const;

export type Documento = keyof typeof DECLARACAO;

export const quandoCompleto = (iso: string) =>
  new Date(iso).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit' });

/** Situação de um termo para a lista. */
export function situacaoTermo(t: Pick<Termo, 'assinatura' | 'substituido_por'>): { rotulo: string; tipo: 'ok' | 'pendente' | 'antigo' } {
  if (t.substituido_por) return { rotulo: t.assinatura ? 'Assinado · substituído' : 'Substituído', tipo: 'antigo' };
  if (t.assinatura) return { rotulo: 'Assinado', tipo: 'ok' };
  return { rotulo: 'Aguardando assinatura', tipo: 'pendente' };
}

const BASE = (import.meta.env.VITE_API_URL as string | undefined)?.replace(/\/$/, '') ?? '/api';

/** A imagem da assinatura não tem link público: busca com o token e devolve um endereço local (blob:). */
export async function urlDaAssinatura(id: number): Promise<string> {
  const r = await fetch(`${BASE}/assinaturas/${id}/imagem`, { headers: { Authorization: `Bearer ${lerSessao()?.token ?? ''}` } });
  if (!r.ok) throw new ApiError(r.status, 'Não foi possível abrir a assinatura.');
  return URL.createObjectURL(await r.blob());
}
