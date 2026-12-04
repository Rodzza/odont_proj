import { useCallback, useEffect, useState } from 'react';
import { api } from './api';

/** Recursos que dependem do plano (o resto todo plano tem). Mesmos nomes de backend/app/planos.py. */
export type Recurso =
  | 'painel_financeiro'
  | 'materiais'
  | 'lembrete_whatsapp'
  | 'precisa_atencao'
  | 'ortodontia'
  | 'implantodontia'
  | 'ia';

export type CodigoPlano = 'essencial' | 'profissional' | 'clinica' | 'fundador';
export type Situacao = 'ativa' | 'pendente' | 'atrasada' | 'suspensa';

export interface PlanoVenda {
  codigo: Exclude<CodigoPlano, 'fundador'>;
  nome: string;
  preco: number; // centavos/mês
  dentistas: number | null;
  secretarias: number | null;
  destaques: string[];
  disponivel: boolean;
}

export interface MeuPlano {
  plano: CodigoPlano;
  nome: string;
  situacao: Situacao;
  recursos: string[];
  fim_periodo: string | null;
  pode_gerenciar: boolean;
  pagamento_configurado: boolean;
  planos: PlanoVenda[];
}

export const temRecurso = (p: MeuPlano | null, r: Recurso): boolean => !p || p.recursos.includes(r);

/** Faixa de aviso no topo do app; null quando está tudo em dia. */
export function avisoDoPlano(p: MeuPlano | null): string | null {
  if (!p) return null;
  if (p.situacao === 'suspensa') return 'Assinatura suspensa: você ainda vê tudo, mas não consegue gravar. Regularize em Plano.';
  if (p.situacao === 'atrasada') return 'O último pagamento não passou. Atualize o cartão em Plano para não ser suspenso.';
  if (p.situacao === 'pendente') return 'Pagamento em análise. O plano ativa assim que for confirmado.';
  return null;
}

/** Ordem dos planos à venda, para saber se a troca é para cima ou para baixo. */
const ORDEM: CodigoPlano[] = ['essencial', 'profissional', 'clinica', 'fundador'];
export const acimaDe = (a: CodigoPlano, b: CodigoPlano) => ORDEM.indexOf(a) > ORDEM.indexOf(b);

export function usePlano() {
  const [plano, setPlano] = useState<MeuPlano | null>(null);
  const recarregar = useCallback(() => {
    api<MeuPlano>('/plano')
      .then(setPlano)
      .catch(() => setPlano(null)); // sem resposta: não esconde nada
  }, []);
  useEffect(recarregar, [recarregar]);
  return { plano, recarregar };
}
