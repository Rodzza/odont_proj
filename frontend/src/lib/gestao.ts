import type { Procedimento } from './api';

const normal = (t: string) =>
  t
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .trim()
    .replace(/\s+/g, ' ');

/** Acha na tabela de preços o procedimento escrito na consulta, com o mesmo critério do servidor:
 * nome igual, ou um contém o outro ("Canal" -> "Tratamento de canal"). */
export function procDaTabela(texto: string, procs: Procedimento[]): Procedimento | null {
  const alvo = normal(texto);
  if (alvo.length < 3) return null;
  const ativos = procs.filter((p) => p.ativo);
  return ativos.find((p) => normal(p.nome) === alvo) ?? ativos.find((p) => normal(p.nome).includes(alvo) || alvo.includes(normal(p.nome))) ?? null;
}

/** Quantidade: vírgula é decimal ("0,5"); sem vírgula, ponto também é decimal ("0.5"), como em lerReais. */
export const lerQtd = (t: string): number | null => {
  const s = t.trim();
  const n = Number(s.includes(',') ? s.replace(/\./g, '').replace(',', '.') : s);
  return s && Number.isFinite(n) && n >= 0 ? n : null;
};
