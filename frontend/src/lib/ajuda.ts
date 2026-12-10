import { api } from './api';

/** Um passo do tour. `alvo` é o valor do atributo data-tour do elemento destacado; sem alvo, o cartão fica no centro. */
export interface PassoTour {
  alvo?: string;
  titulo: string;
  texto: string;
}

export const PASSOS_TOUR: PassoTour[] = [
  {
    titulo: 'Bem-vindo ao DentFlow',
    texto: 'Em menos de um minuto mostramos onde fica cada coisa. Você pode pular e rever quando quiser em Ajuda.',
  },
  {
    alvo: 'agenda',
    titulo: 'Agenda',
    texto:
      'Seu dia e sua semana. Toque num horário livre para marcar, mude a situação da consulta (confirmada, atendida, faltou) e confirme com o paciente pelo WhatsApp em um toque.',
  },
  {
    alvo: 'pacientes',
    titulo: 'Pacientes e prontuário',
    texto:
      'Cadastre e busque pacientes. Dentro de cada um fica o prontuário completo: anamnese, odontograma, periodontograma, evolução, anexos (raio-X e fotos), orçamentos e tratamentos.',
  },
  {
    alvo: 'financeiro',
    titulo: 'Financeiro',
    texto:
      'Quanto entrou no mês, quanto falta receber e quem está atrasado. Registre o que recebeu e lembre quem atrasou pelo WhatsApp com a mensagem pronta.',
  },
  {
    alvo: 'plano',
    titulo: 'Plano',
    texto: 'Seu plano, o que o DentFlow fez pelo consultório no mês e a troca de plano quando o consultório crescer.',
  },
  {
    alvo: 'ajuda',
    titulo: 'Ajuda sempre aqui',
    texto: 'O passo a passo de cada tela fica em Ajuda. De lá você também pode rever este tour.',
  },
];

const PASSO_UPGRADE: PassoTour = {
  alvo: 'upgrade',
  titulo: 'Fazer upgrade',
  texto: 'Quando o consultório crescer, este botão mostra o que os outros planos liberam. A troca é na hora, sem falar com ninguém.',
};

/** Passos do tour; o do botão de upgrade só entra para quem vê o botão. */
export const passosDoTour = (comUpgrade: boolean): PassoTour[] =>
  comUpgrade ? [...PASSOS_TOUR.slice(0, -1), PASSO_UPGRADE, PASSOS_TOUR[PASSOS_TOUR.length - 1]] : PASSOS_TOUR;

/** Guia de cada aba, mostrado na tela Ajuda. */
export interface SecaoGuia {
  id: string;
  titulo: string;
  resumo: string;
  passos: string[];
}

export const GUIA: SecaoGuia[] = [
  {
    id: 'agenda',
    titulo: 'Agenda',
    resumo: 'Marcar, confirmar e acompanhar as consultas do dia e da semana.',
    passos: [
      'Use as setas para trocar de semana e toque no dia para ver os horários.',
      'Toque em "Marcar consulta" ou num horário livre da grade, escolha o paciente, o procedimento e a duração.',
      'Toque numa consulta para editar, mudar a situação (confirmada, atendida, faltou, cancelada) ou confirmar pelo WhatsApp.',
      'O número de consultas "a confirmar" aparece no topo: confirme na véspera para evitar faltas.',
    ],
  },
  {
    id: 'pacientes',
    titulo: 'Pacientes',
    resumo: 'Cadastro, busca e o prontuário completo de cada paciente.',
    passos: [
      'Busque pelo nome ou toque em "Cadastrar paciente". O telefone com WhatsApp permite confirmar e cobrar em um toque.',
      'Paciente não se apaga (o prontuário tem guarda obrigatória): quando ele deixar de vir, use "Arquivar paciente".',
      'Abra o paciente para ver as próximas e as últimas consultas, os alertas de saúde e o prontuário.',
    ],
  },
  {
    id: 'prontuario',
    titulo: 'Prontuário (dentro do paciente)',
    resumo: 'Tudo o que foi visto e feito, em abas.',
    passos: [
      'Anamnese no modelo da ficha padrão: informações do paciente, saúde geral, odontológica, oclusão, atividade física e exame físico. Os alertas aparecem em destaque antes de atender.',
      'Odontograma: toque no dente e marque a situação e as faces. O que for marcado como a fazer vira sugestão de orçamento.',
      'Periodontograma: registre profundidade de sondagem, sangramento e recessão; o gráfico e os índices saem sozinhos.',
      'Evolução: anote o que foi feito em cada atendimento. Anotação não se apaga; se errar, faça uma retificação.',
      'Anexos: guarde raio-X, fotos e documentos do paciente com segurança.',
    ],
  },
  {
    id: 'orcamentos',
    titulo: 'Orçamentos e tratamentos',
    resumo: 'Do orçamento aprovado às parcelas e ao tratamento concluído.',
    passos: [
      'Em Orçamentos, monte os itens (ou use a sugestão do odontograma), dê desconto e salve.',
      'Ao aprovar, escolha o número de parcelas e o primeiro vencimento: as parcelas vão para o Financeiro.',
      'Em Tratamentos, acompanhe o que está em andamento e finalize cada item quando concluir.',
    ],
  },
  {
    id: 'financeiro',
    titulo: 'Financeiro',
    resumo: 'Recebimentos do mês e contas a receber de todos os pacientes.',
    passos: [
      'No topo, troque o mês e veja quanto entrou, por forma de pagamento.',
      'Em "Contas a receber", as parcelas atrasadas aparecem primeiro, com o botão "Lembrar no WhatsApp" e a mensagem pronta.',
      'Toque em "Receber" para registrar o pagamento. Se errar, use "Estornar" no orçamento do paciente (fica registrado quem fez).',
      'Em "Tabela de preços", cadastre seus procedimentos e valores para montar orçamentos mais rápido.',
    ],
  },
  {
    id: 'plano',
    titulo: 'Plano',
    resumo: 'Assinatura, pagamento e o resumo do que o DentFlow fez no mês.',
    passos: [
      'Veja seu plano e o que cada plano inclui. Para trocar, toque em "Mudar para…"; a diferença entra no próximo pagamento.',
      'Cartão, notas e cancelamento ficam em "Cartão, notas e cancelamento".',
    ],
  },
];

export const lerAjuda = () => api<{ tour_visto: boolean }>('/ajuda');
export const marcarTourVisto = () => api<{ tour_visto: boolean }>('/ajuda/tour', { method: 'POST' });

export interface ValorMes {
  mes: string;
  consultas: number;
  confirmadas: number;
  faltas: number;
  pacientes_novos: number;
  recebido: number;
  pagamentos: number;
  orcamentos_aprovados: number;
  valor_aprovado: number;
  minutos_poupados: number;
}
export const lerValor = () => api<ValorMes>('/ajuda/valor');

/** "2 h 15 min", "45 min". */
export function tempo(minutos: number): string {
  const h = Math.floor(minutos / 60);
  const m = minutos % 60;
  if (h === 0) return `${m} min`;
  return m === 0 ? `${h} h` : `${h} h ${m} min`;
}

/** Faltas sobre as consultas do mês, em %, arredondado; null sem consultas. */
export const taxaFaltas = (v: Pick<ValorMes, 'consultas' | 'faltas'>): number | null =>
  v.consultas > 0 ? Math.round((v.faltas / v.consultas) * 100) : null;
