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
  para_quem: string;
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
  /** Cancelada para o fim do período pago: usa até cancela_em e não é cobrada de novo. */
  cancelamento_agendado?: boolean;
  cancela_em?: string | null;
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

/** O que cada recurso pago resolve, em palavras do consultório. Usado nos convites de upgrade. */
export const RECURSOS_PAGOS: Record<Recurso, { titulo: string; ganho: string; plano: 'Profissional' | 'Clínica' }> = {
  painel_financeiro: {
    titulo: 'Painel do mês',
    ganho: 'Veja quanto entrou, quanto vai entrar e quanto sobra depois das despesas, sem planilha.',
    plano: 'Profissional',
  },
  materiais: {
    titulo: 'Controle de materiais',
    ganho: 'Saiba o que está acabando e quanto cada procedimento custa de material.',
    plano: 'Profissional',
  },
  lembrete_whatsapp: {
    titulo: 'Lembrete automático pelo WhatsApp',
    ganho: 'O paciente recebe o lembrete sozinho na véspera. Menos faltas, sem ninguém mandar mensagem um por um.',
    plano: 'Profissional',
  },
  precisa_atencao: {
    titulo: 'Lista "precisa de atenção"',
    ganho: 'Pacientes que sumiram, orçamentos parados e parcelas atrasadas numa lista só, para ninguém ficar esquecido.',
    plano: 'Profissional',
  },
  ortodontia: {
    titulo: 'Ortodontia',
    ganho: 'Ficha do aparelho, manutenções e evolução do tratamento ortodôntico de cada paciente.',
    plano: 'Clínica',
  },
  implantodontia: {
    titulo: 'Implantodontia',
    ganho: 'Planejamento e acompanhamento dos implantes por paciente.',
    plano: 'Clínica',
  },
  ia: {
    titulo: 'IA no prontuário',
    ganho: 'Resumo do histórico do paciente e respostas rápidas sobre o prontuário.',
    plano: 'Clínica',
  },
};

/** Recursos pagos que o plano atual ainda não tem (vazio para o Fundador e o Clínica). */
export const recursosBloqueados = (p: MeuPlano | null): Recurso[] =>
  p ? (Object.keys(RECURSOS_PAGOS) as Recurso[]).filter((r) => !p.recursos.includes(r)) : [];

/** Botão de upgrade fica sempre visível para quem tem plano pago abaixo do Clínica. */
export const mostraUpgrade = (p: MeuPlano | null): boolean =>
  !!p && (p.plano === 'essencial' || p.plano === 'profissional') && p.situacao !== 'suspensa';
