import { api } from './api';

/**
 * Onboarding guiado por objetivo. Uma pergunta por tela; cada resposta muda o próximo passo.
 * Mesmos códigos de backend/app/routers/onboarding.py.
 */

export type Papel = 'dono' | 'dentista' | 'gerente' | 'outro';
export type Objetivo = 'agenda' | 'faltas' | 'retorno' | 'financeiro' | 'whatsapp';
export type Evitar = 'perder_pacientes' | 'trabalhar_mais' | 'agenda_vazia' | 'retrabalho' | 'inadimplencia';
export type Cadeiras = '1' | '2_3' | '4_mais';
export type Atendimentos = 'ate_20' | '20_50' | '50_100' | 'mais_100';
export type ComoAgenda = 'whatsapp_papel' | 'planilha' | 'outro_sistema' | 'sistema_ruim';
export type PassoConfig = 'agenda' | 'equipe' | 'lembretes';
export type Etapa =
  | 'acolhimento' | 'papel' | 'objetivo' | 'detalhe' | 'evitar' | 'cadeiras' | 'atendimentos' | 'como_agenda'
  | 'resumo' | 'plano' | 'teste' | PassoConfig | 'vitoria' | 'fim';

export interface Respostas {
  papel: Papel | null;
  objetivo: Objetivo | null;
  detalhe: string | null;
  evitar: Evitar[];
  cadeiras: Cadeiras | null;
  atendimentos: Atendimentos | null;
  como_agenda: ComoAgenda | null;
}

export interface Membro {
  nome: string;
  funcao: 'dentista' | 'secretaria' | 'outro';
  email: string | null;
}

export interface Perfil {
  respostas: Respostas;
  etapa: Etapa;
  equipe: Membro[];
  config_feita: PassoConfig[];
  mostrar: boolean;
  concluido: boolean;
  teste_iniciado_em: string | null;
  teste_ate: string | null;
  primeira_vitoria_em: string | null;
}

export const VAZIO: Respostas = {
  papel: null, objetivo: null, detalhe: null, evitar: [], cadeiras: null, atendimentos: null, como_agenda: null,
};

export interface Opcao<T extends string = string> {
  valor: T;
  rotulo: string;
}

// ---------- Perguntas e opções ----------

export const PAPEIS: Opcao<Papel>[] = [
  { valor: 'dono', rotulo: 'Dono ou sócio' },
  { valor: 'dentista', rotulo: 'Dentista' },
  { valor: 'gerente', rotulo: 'Gerente ou recepcionista' },
  { valor: 'outro', rotulo: 'Outro' },
];

export const OBJETIVOS: Opcao<Objetivo>[] = [
  { valor: 'agenda', rotulo: 'Preencher a agenda e reduzir buracos' },
  { valor: 'faltas', rotulo: 'Diminuir faltas e cancelamentos' },
  { valor: 'retorno', rotulo: 'Fazer os pacientes voltarem para retorno e tratamento' },
  { valor: 'financeiro', rotulo: 'Organizar o financeiro e os repasses' },
  { valor: 'whatsapp', rotulo: 'Gastar menos tempo confirmando consultas no WhatsApp' },
];

/** Tela 4: a pergunta e as opções dependem do objetivo escolhido na tela 3. */
export const DETALHE: Record<Objetivo, { pergunta: string; opcoes: Opcao[] }> = {
  faltas: {
    pergunta: 'O que mais acontece hoje?',
    opcoes: [
      { valor: 'sem_avisar', rotulo: 'Falta sem avisar' },
      { valor: 'cancela_em_cima', rotulo: 'Cancela em cima da hora' },
      { valor: 'confirma_nao_vem', rotulo: 'Confirma e não aparece' },
      { valor: 'nao_remarca', rotulo: 'Não consigo remarcar rápido' },
    ],
  },
  agenda: {
    pergunta: 'Onde você mais perde pacientes?',
    opcoes: [
      { valor: 'sem_lista_espera', rotulo: 'Não tenho lista de espera' },
      { valor: 'vagos_nao_oferecidos', rotulo: 'Horários vagos não são oferecidos' },
      { valor: 'retorno_na_saida', rotulo: 'O paciente não agenda o retorno na saída' },
      { valor: 'nao_sei_livres', rotulo: 'Não sei quais horários estão livres' },
    ],
  },
  retorno: {
    pergunta: 'Quando o paciente termina um tratamento, o que acontece?',
    opcoes: [
      { valor: 'ninguem_acompanha', rotulo: 'Ninguém acompanha o retorno' },
      { valor: 'so_quando_procura', rotulo: 'Só lembramos quando ele procura' },
      { valor: 'liga_sem_tempo', rotulo: 'Tentamos ligar, mas nem sempre dá tempo' },
    ],
  },
  financeiro: {
    pergunta: 'O que mais bagunça o financeiro hoje?',
    opcoes: [
      { valor: 'repasses', rotulo: 'Repasses e comissões' },
      { valor: 'inadimplencia', rotulo: 'Inadimplência' },
      { valor: 'faturamento', rotulo: 'Não sei quanto a clínica faturou no mês' },
      { valor: 'planilhas', rotulo: 'Tudo em planilhas separadas' },
    ],
  },
  whatsapp: {
    pergunta: 'Quanto tempo a equipe perde por dia confirmando consultas?',
    opcoes: [
      { valor: 'menos_1h', rotulo: 'Menos de 1 hora' },
      { valor: '1_3h', rotulo: '1 a 3 horas' },
      { valor: 'mais_3h', rotulo: 'Mais de 3 horas' },
      { valor: 'nao_sei', rotulo: 'Não sei, mas é muito' },
    ],
  },
};

export const EVITAR: Opcao<Evitar>[] = [
  { valor: 'perder_pacientes', rotulo: 'Perder pacientes para outra clínica' },
  { valor: 'trabalhar_mais', rotulo: 'Trabalhar mais sem ganhar mais' },
  { valor: 'agenda_vazia', rotulo: 'Agenda vazia na semana' },
  { valor: 'retrabalho', rotulo: 'Retrabalho manual' },
  { valor: 'inadimplencia', rotulo: 'Inadimplência' },
];
export const MAX_EVITAR = 2;

export const CADEIRAS: Opcao<Cadeiras>[] = [
  { valor: '1', rotulo: '1' },
  { valor: '2_3', rotulo: '2 a 3' },
  { valor: '4_mais', rotulo: '4 ou mais' },
];

export const ATENDIMENTOS: Opcao<Atendimentos>[] = [
  { valor: 'ate_20', rotulo: 'Até 20' },
  { valor: '20_50', rotulo: '20 a 50' },
  { valor: '50_100', rotulo: '50 a 100' },
  { valor: 'mais_100', rotulo: 'Mais de 100' },
];

export const COMO_AGENDA: Opcao<ComoAgenda>[] = [
  { valor: 'whatsapp_papel', rotulo: 'WhatsApp ou papel' },
  { valor: 'planilha', rotulo: 'Planilha' },
  { valor: 'outro_sistema', rotulo: 'Outro sistema' },
  { valor: 'sistema_ruim', rotulo: 'Já usamos um sistema, mas não funciona bem' },
];

export const rotulo = (opcoes: Opcao[], v: string | null | undefined) => opcoes.find((o) => o.valor === v)?.rotulo ?? '';

// ---------- Tom de voz pelo papel (tela 2) ----------

export interface Tom {
  /** "sua clínica" para quem é dono; "a clínica" para quem trabalha nela. */
  clinica: string;
  /** "na sua clínica" ou "na clínica". */
  na: string;
  quem: string; // usado no resumo: "Entendi: você é ..."
  /** Subtítulo de cada pergunta, no ponto de vista de quem responde. */
  sub: Partial<Record<Etapa, string>>;
}

export function tom(papel: Papel | null): Tom {
  switch (papel) {
    case 'dono':
      return {
        clinica: 'sua clínica',
        na: 'na sua clínica',
        quem: 'dono ou sócio',
        sub: {
          objetivo: 'Pense no que mais pesa no faturamento hoje.',
          evitar: 'É o seu negócio: o que tiraria o seu sono?',
          cadeiras: 'Para dimensionar o plano ao tamanho do seu negócio.',
          como_agenda: 'Sem julgamento: a gente parte de onde a clínica está.',
        },
      };
    case 'dentista':
      return {
        clinica: 'sua clínica',
        na: 'na sua clínica',
        quem: 'dentista',
        sub: {
          objetivo: 'Pense no que mais atrapalha a sua agenda e o seu atendimento.',
          evitar: 'O que mais atrapalha quem está na cadeira?',
          cadeiras: 'Conte você e quem mais atende.',
          como_agenda: 'Sem julgamento: a gente parte de onde você está.',
        },
      };
    case 'gerente':
      return {
        clinica: 'a clínica',
        na: 'na clínica',
        quem: 'gerente ou recepcionista',
        sub: {
          objetivo: 'Pense no que mais toma o seu dia na recepção.',
          evitar: 'O que mais dá dor de cabeça para quem cuida da agenda?',
          cadeiras: 'Quantas agendas você organiza hoje.',
          como_agenda: 'Sem julgamento: a gente parte do jeito que você já trabalha.',
        },
      };
    default:
      return {
        clinica: 'a clínica',
        na: 'na clínica',
        quem: 'parte da equipe',
        sub: {
          objetivo: 'Pense no que mais atrapalha o dia a dia da clínica.',
          evitar: 'O que mais atrapalharia a clínica?',
          cadeiras: 'Uma ideia já basta.',
          como_agenda: 'Sem julgamento: a gente parte de onde a clínica está.',
        },
      };
  }
}

// ---------- Resultado de cada objetivo (venda o resultado, não o app) ----------

export const RESULTADO: Record<Objetivo, { quer: string; titulo: string; acontecer: string }> = {
  agenda: { quer: 'preencher a agenda e reduzir os buracos', titulo: 'agenda cheia, sem buracos', acontecer: 'a agenda cheia' },
  faltas: { quer: 'diminuir faltas e cancelamentos', titulo: 'menos faltas e cancelamentos', acontecer: 'a queda nas faltas' },
  retorno: {
    quer: 'fazer os pacientes voltarem para retorno e tratamento',
    titulo: 'pacientes que voltam',
    acontecer: 'a volta dos pacientes',
  },
  financeiro: { quer: 'organizar o financeiro e os repasses', titulo: 'um financeiro organizado', acontecer: 'o financeiro organizado' },
  whatsapp: {
    quer: 'gastar menos tempo confirmando consultas no WhatsApp',
    titulo: 'menos tempo no WhatsApp',
    acontecer: 'a equipe ganhando horas no dia',
  },
};

const MEIO: Record<ComoAgenda, string> = {
  whatsapp_papel: 'WhatsApp ou papel',
  planilha: 'planilha',
  outro_sistema: 'outro sistema',
  sistema_ruim: 'um sistema que não funciona bem',
};

/** Tela 8: "Entendi: você é [papel], quer [objetivo] e hoje agenda por [meio]." */
export function frasesResumo(r: Respostas): string {
  const t = tom(r.papel);
  const quer = r.objetivo ? RESULTADO[r.objetivo].quer : '';
  const meio = r.como_agenda ? MEIO[r.como_agenda] : '';
  return `Entendi: você é ${t.quem}, quer ${quer} e hoje agenda por ${meio}.`;
}

// ---------- Plano personalizado (tela 9) ----------

export type Destino = 'agenda' | 'pacientes' | 'financeiro';
export interface PassoPlano {
  id: string;
  titulo: string; // o resultado
  texto: string; // como chega lá, em uma frase
  destino: Destino; // onde isso acontece no app (usado na tela Início)
}

/**
 * Só promete o que o DentFlow já faz hoje (confirmação em um toque, contas a receber, tratamentos...).
 * Lista de espera, confirmação automática, repasses e lista de retorno ainda não existem.
 */
const PASSOS: Record<Objetivo, PassoPlano[]> = {
  faltas: [
    { id: 'confirmar', titulo: 'Cada paciente confirmado na véspera', texto: 'Uma mensagem pronta no WhatsApp para cada consulta de amanhã, enviada em um toque.', destino: 'agenda' },
    { id: 'quem_falta', titulo: 'Saber cedo quem ainda não confirmou', texto: 'A agenda mostra quantas consultas estão a confirmar, para agir antes de o horário ficar vazio.', destino: 'agenda' },
    { id: 'remarcar', titulo: 'Horário de quem cancelou ocupado de novo', texto: 'Remarque em segundos e veja a semana inteira para encaixar outro paciente.', destino: 'agenda' },
  ],
  agenda: [
    { id: 'buracos', titulo: 'Ver de relance onde estão os buracos', texto: 'A semana inteira na tela, com os horários livres à vista.', destino: 'agenda' },
    { id: 'retorno_saida', titulo: 'Retorno marcado antes de o paciente sair', texto: 'A próxima consulta marcada ainda na cadeira, em poucos toques.', destino: 'agenda' },
    { id: 'encaixe', titulo: 'Horário livre preenchido no mesmo dia', texto: 'Toque no horário vago, escolha o paciente e mande a confirmação pelo WhatsApp.', destino: 'agenda' },
  ],
  retorno: [
    { id: 'retorno_saida', titulo: 'Retorno marcado antes de o paciente sair', texto: 'A próxima consulta marcada ainda na cadeira, sem depender de ele lembrar.', destino: 'agenda' },
    { id: 'tratamentos', titulo: 'Cada tratamento acompanhado até o fim', texto: 'O que está em andamento fica à vista em cada paciente até ser concluído.', destino: 'pacientes' },
    { id: 'sumiu', titulo: 'Saber quem não volta há tempo', texto: 'Na ficha de cada paciente, a última e a próxima consulta: fica fácil chamar quem sumiu.', destino: 'pacientes' },
  ],
  financeiro: [
    { id: 'faturou', titulo: 'Saber quanto a clínica recebeu no mês', texto: 'O total do mês por forma de pagamento, sem somar planilha.', destino: 'financeiro' },
    { id: 'cobrar', titulo: 'Cobrar quem atrasou sem constrangimento', texto: 'Parcelas atrasadas primeiro, com a mensagem de cobrança pronta no WhatsApp.', destino: 'financeiro' },
    { id: 'um_lugar', titulo: 'Recebimentos num lugar só', texto: 'Orçamento aprovado vira parcelas a receber na hora. Adeus planilhas separadas.', destino: 'financeiro' },
  ],
  whatsapp: [
    { id: 'um_toque', titulo: 'Confirmação em um toque, não digitada', texto: 'A mensagem já sai com o nome, o dia e a hora do paciente. É só enviar.', destino: 'agenda' },
    { id: 'so_quem_falta', titulo: 'Falar só com quem precisa', texto: 'A agenda mostra quem falta confirmar; quem já confirmou não toma mais o seu tempo.', destino: 'agenda' },
    { id: 'tempo', titulo: 'Ver as horas que a equipe ganhou', texto: 'Todo mês você vê quantas consultas foram confirmadas e o tempo poupado.', destino: 'agenda' },
  ],
};

/** A resposta da tela 4 decide qual passo vem primeiro (e ajusta o texto quando faz sentido). */
const PRIMEIRO: Record<string, string> = {
  nao_remarca: 'remarcar',
  cancela_em_cima: 'remarcar',
  nao_sei_livres: 'buracos',
  retorno_na_saida: 'retorno_saida',
  vagos_nao_oferecidos: 'encaixe',
  sem_lista_espera: 'encaixe',
  ninguem_acompanha: 'tratamentos',
  inadimplencia: 'cobrar',
  faturamento: 'faturou',
  planilhas: 'um_lugar',
};

export function planoPersonalizado(r: Respostas): PassoPlano[] {
  if (!r.objetivo) return [];
  let passos = PASSOS[r.objetivo].map((p) => ({ ...p }));
  const primeiro = r.detalhe ? PRIMEIRO[r.detalhe] : undefined;
  if (primeiro) passos = [...passos.filter((p) => p.id === primeiro), ...passos.filter((p) => p.id !== primeiro)];
  if (r.detalhe === 'confirma_nao_vem') {
    const p = passos.find((x) => x.id === 'quem_falta')!;
    p.titulo = 'Ver quem confirma e não aparece';
    p.texto = 'Marque a falta na consulta e veja as faltas do mês, para agir com quem repete.';
  }
  return passos;
}

const HORAS: Record<string, string> = {
  menos_1h: 'Quase 1 hora por dia',
  '1_3h': 'De 1 a 3 horas por dia',
  mais_3h: 'Mais de 3 horas por dia',
  nao_sei: 'Muito tempo todo dia',
};

/** Frase de impacto acima dos passos, usando as respostas. */
export function porQue(r: Respostas): string {
  if (r.objetivo === 'whatsapp' && r.detalhe) return `${HORAS[r.detalhe]} confirmando consultas. Vamos devolver esse tempo.`;
  const vol: Record<Atendimentos, string> = { ate_20: 'até 20', '20_50': '20 a 50', '50_100': '50 a 100', mais_100: 'mais de 100' };
  if (r.atendimentos && r.objetivo === 'faltas') return `Com ${vol[r.atendimentos]} atendimentos por semana, cada falta evitada é dinheiro de volta.`;
  if (r.atendimentos && r.objetivo === 'agenda') return `Com ${vol[r.atendimentos]} atendimentos por semana, cada buraco preenchido conta.`;
  if (r.objetivo === 'retorno') return 'Paciente que volta é o paciente mais barato de conquistar.';
  if (r.objetivo === 'financeiro') return 'Saber quanto entra e quem deve é o primeiro passo para sobrar mais no fim do mês.';
  return '';
}

/** "E longe do que você quer evitar: agenda vazia na semana e inadimplência." */
export function fraseEvitar(r: Respostas): string {
  if (!r.evitar.length) return '';
  const itens = r.evitar.map((e) => rotulo(EVITAR, e).toLowerCase());
  return `E longe do que você quer evitar: ${itens.join(' e ')}.`;
}

// ---------- Ordem das telas e ramificação ----------

/** Perguntas antes do plano, na ordem. A barra de progresso conta estas. */
export const PERGUNTAS: Etapa[] = ['papel', 'objetivo', 'detalhe', 'evitar', 'cadeiras', 'atendimentos', 'como_agenda'];
const ANTES_DO_TESTE: Etapa[] = ['acolhimento', ...PERGUNTAS, 'resumo', 'plano'];
export const CONFIG: PassoConfig[] = ['agenda', 'equipe', 'lembretes'];

export interface Contexto {
  pagante: boolean; // já paga um plano: não vê o paywall
  emTeste: boolean; // já começou o teste: mudar respostas não mostra o paywall de novo
  feitos: PassoConfig[]; // passos de configuração já feitos
  vitoria?: boolean; // acabou de confirmar a primeira consulta
}

/** Próximo passo de configuração ainda não feito depois de `atual` (ou "fim"). */
function proximaConfig(atual: PassoConfig | null, feitos: PassoConfig[]): Etapa {
  const depois = atual ? CONFIG.slice(CONFIG.indexOf(atual) + 1) : CONFIG;
  return depois.find((c) => !feitos.includes(c)) ?? 'fim';
}

/** Próxima tela, de acordo com as respostas e com o que já foi feito. */
export function proxima(etapa: Etapa, ctx: Contexto): Etapa {
  const i = ANTES_DO_TESTE.indexOf(etapa);
  if (i >= 0 && i < ANTES_DO_TESTE.length - 1) return ANTES_DO_TESTE[i + 1]!;
  if (etapa === 'plano') return ctx.pagante || ctx.emTeste ? proximaConfig(null, ctx.feitos) : 'teste';
  if (etapa === 'teste') return proximaConfig(null, ctx.feitos);
  if (etapa === 'lembretes' && ctx.vitoria) return 'vitoria';
  if (CONFIG.includes(etapa as PassoConfig)) return proximaConfig(etapa as PassoConfig, ctx.feitos);
  return 'fim';
}

/** Tela anterior (botão Voltar). Do teste em diante não se volta para as perguntas: elas mudam em Início. */
export function anterior(etapa: Etapa): Etapa | null {
  const i = ANTES_DO_TESTE.indexOf(etapa);
  if (i > 0) return ANTES_DO_TESTE[i - 1]!;
  if (etapa === 'teste') return 'plano';
  if (etapa === 'equipe') return 'agenda';
  if (etapa === 'lembretes') return 'equipe';
  return null;
}

/** Progresso (0 a 100) nas perguntas; resumo e plano ficam cheios. */
export function progresso(etapa: Etapa): number {
  const i = PERGUNTAS.indexOf(etapa);
  if (i >= 0) return Math.round(((i + 1) / (PERGUNTAS.length + 1)) * 100);
  if (etapa === 'acolhimento') return 0;
  return 100;
}

/** Ao trocar o objetivo, a resposta da tela 4 do objetivo antigo deixa de valer. */
export function responder(r: Respostas, campo: keyof Respostas, valor: string | string[]): Respostas {
  const nova = { ...r, [campo]: valor } as Respostas;
  if (campo === 'objetivo' && valor !== r.objetivo) nova.detalhe = null;
  return nova;
}

/** Até 2 escolhas: tocar de novo desmarca; com 2 marcadas, a terceira não entra. */
export function alternarEvitar(lista: Evitar[], v: Evitar): Evitar[] {
  if (lista.includes(v)) return lista.filter((x) => x !== v);
  return lista.length >= MAX_EVITAR ? lista : [...lista, v];
}

export const respondida = (r: Respostas, etapa: Etapa): boolean => {
  if (etapa === 'evitar') return r.evitar.length > 0;
  if (PERGUNTAS.includes(etapa)) return !!r[etapa as keyof Respostas];
  return true;
};

/** Quem atende sozinho vê a tela de equipe mais curta ("Só eu, por enquanto"). */
export const atendeSozinho = (r: Respostas) => r.cadeiras === '1' && (r.papel === 'dono' || r.papel === 'dentista');
/** Quem vem de outro sistema ouve que dá para trazer os pacientes. */
export const vemDeSistema = (r: Respostas) => r.como_agenda === 'outro_sistema' || r.como_agenda === 'sistema_ruim';

// ---------- API ----------

export const lerPerfil = () => api<Perfil>('/onboarding');
export const salvarPerfil = (dados: Partial<Pick<Perfil, 'respostas' | 'etapa' | 'equipe' | 'config_feita'>>) =>
  api<Perfil>('/onboarding', { method: 'PUT', body: dados });
export const comecarTeste = () => api<Perfil>('/onboarding/teste', { method: 'POST' });
export const registrarVitoria = () => api<Perfil>('/onboarding/vitoria', { method: 'POST' });
