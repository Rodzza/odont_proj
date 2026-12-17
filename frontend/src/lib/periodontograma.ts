/** Regras do periodontograma (sem React, para testar). Mesma conta do servidor. */
import { ARCADAS, ehSuperior } from './odontograma';

export type Sitio = 'DV' | 'V' | 'MV' | 'DL' | 'L' | 'ML';
export type FaceFurca = 'V' | 'L' | 'M' | 'D';
export type Lado = 'vestibular' | 'lingual';

export interface SitioPerio {
  ps?: number | null;
  mg?: number | null;
  sangramento?: boolean;
  supuracao?: boolean;
  placa?: boolean;
}
export interface DentePerio {
  ausente?: boolean;
  implante?: boolean;
  mobilidade?: number | null;
  furca?: Partial<Record<FaceFurca, number>>;
  sitios?: Partial<Record<Sitio, SitioPerio>>;
}
export type Dentes = Record<string, DentePerio>;

export interface ResumoPerio {
  dentes_presentes: number;
  sitios: number;
  sangramento_pct: number;
  placa_pct: number;
  supuracao: number;
  ps_media: number | null;
  nic_medio: number | null;
  ps_4_5: number;
  ps_6_mais: number;
}
export interface Exame {
  id: number;
  data: string;
  observacao: string | null;
  dentes: Dentes;
  autor: string;
  resumo: ResumoPerio;
  criado_em: string;
  atualizado_em: string;
}

export const SUPERIOR = [...ARCADAS.permanente.superior[0], ...ARCADAS.permanente.superior[1]];
export const INFERIOR = [...ARCADAS.permanente.inferior[0], ...ARCADAS.permanente.inferior[1]];
const TODOS = [...SUPERIOR, ...INFERIOR];

const ladoDireitoDoPaciente = (n: number) => [1, 4].includes(Math.floor(n / 10));

/** Os 3 sítios de uma face na ordem em que aparecem na tela (distal fica do lado de fora da arcada). */
export function sitiosNaTela(n: number, lado: Lado): Sitio[] {
  const s: Sitio[] = lado === 'vestibular' ? ['DV', 'V', 'MV'] : ['DL', 'L', 'ML'];
  return ladoDireitoDoPaciente(n) ? s : [...s].reverse();
}

const molar = (n: number) => n % 10 >= 6;
/** Entradas de furca que fazem sentido em cada dente e face. */
export function furcasDe(n: number, lado: Lado): FaceFurca[] {
  const sup = ehSuperior(n);
  if (molar(n)) {
    if (lado === 'vestibular') return ['V'];
    return sup ? ['M', 'D'] : ['L'];
  }
  if (sup && n % 10 === 4 && lado === 'lingual') return ['M', 'D']; // 1º pré-molar superior
  return [];
}

/** Nível de inserção clínica: PS + MG (MG positiva = recessão). */
export const nic = (s: SitioPerio | undefined): number | null => (s?.ps == null ? null : s.ps + (s.mg ?? 0));

export const ROMANO = ['0', 'I', 'II', 'III'];

/** Próximo valor ao tocar num botão de grau (vazio → 0 → I → II → III → vazio). */
export const proximoGrau = (g: number | null | undefined): number | null => (g == null ? 0 : g >= 3 ? null : g + 1);

/** Converte o que foi digitado num campo de mm. */
export function lerMm(texto: string, permiteNegativo: boolean): number | null | undefined {
  const t = texto.trim();
  if (t === '') return null;
  if (permiteNegativo && t === '-') return undefined; // ainda digitando
  if (!/^-?\d{1,2}$/.test(t)) return undefined;
  const v = Number(t);
  if (!permiteNegativo && v < 0) return undefined;
  if (v > 20 || v < -15) return undefined;
  return v;
}

/** Depois de digitar, pula para o próximo campo? "1", "-" e "-1" esperam (podem virar 10+ ou negativo). */
export const deveAvancar = (texto: string): boolean => /^(0|[2-9]|1\d|-[02-9]|-1\d)$/.test(texto.trim());

export function resumo(dentes: Dentes): ResumoPerio {
  const presentes = TODOS.filter((n) => !dentes[n]?.ausente);
  let sangra = 0;
  let placa = 0;
  let supura = 0;
  let ps45 = 0;
  let ps6 = 0;
  const ps: number[] = [];
  const nics: number[] = [];
  for (const n of presentes) {
    for (const s of Object.values(dentes[n]?.sitios ?? {})) {
      if (!s) continue;
      if (s.sangramento) sangra++;
      if (s.placa) placa++;
      if (s.supuracao) supura++;
      if (s.ps != null) {
        ps.push(s.ps);
        if (s.ps >= 6) ps6++;
        else if (s.ps >= 4) ps45++;
        nics.push(s.ps + (s.mg ?? 0));
      }
    }
  }
  const total = presentes.length * 6;
  const pct = (x: number) => (total ? Math.round((1000 * x) / total) / 10 : 0);
  const media = (v: number[]) => (v.length ? Math.round((10 * v.reduce((a, b) => a + b, 0)) / v.length) / 10 : null);
  return {
    dentes_presentes: presentes.length,
    sitios: total,
    sangramento_pct: pct(sangra),
    placa_pct: pct(placa),
    supuracao: supura,
    ps_media: media(ps),
    nic_medio: media(nics),
    ps_4_5: ps45,
    ps_6_mais: ps6,
  };
}

/** Altera um sítio sem mexer no resto (imutável, para o React). */
export function comSitio(dentes: Dentes, n: number, sitio: Sitio, mudanca: Partial<SitioPerio>): Dentes {
  const d = dentes[n] ?? {};
  const s = { ...(d.sitios?.[sitio] ?? {}), ...mudanca };
  return { ...dentes, [n]: { ...d, sitios: { ...(d.sitios ?? {}), [sitio]: s } } };
}

export function comDente(dentes: Dentes, n: number, mudanca: Partial<DentePerio>): Dentes {
  return { ...dentes, [n]: { ...(dentes[n] ?? {}), ...mudanca } };
}
