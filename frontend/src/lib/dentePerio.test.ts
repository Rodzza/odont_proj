import { describe, expect, it } from 'vitest';
import { desenhoDente, forma } from './dentePerio';

describe('desenho dos dentes no periodontograma', () => {
  it('número de raízes por tipo de dente', () => {
    expect([11, 13, 15, 14, 16, 36, 44].map((n) => forma(n).raizes)).toEqual([1, 1, 1, 2, 3, 2, 1]);
    expect(forma(13).raiz).toBeGreaterThan(forma(11).raiz); // canino tem a raiz mais longa
  });

  it('superior com raiz para cima e inferior para baixo', () => {
    const sup = (mm: number) => 100 - mm * 5;
    const inf = (mm: number) => 50 + mm * 5;
    const ys = (p: string) => (p.match(/-?\d+(\.\d+)?/g) ?? []).map(Number).filter((_, i) => i % 2 === 1);
    expect(Math.min(...desenhoDente(13, 33, sup).raizes.flatMap(ys))).toBeLessThan(100);
    expect(Math.max(...desenhoDente(43, 33, inf).raizes.flatMap(ys))).toBeGreaterThan(50);
  });

  it('implante troca as raízes por um parafuso', () => {
    const d = desenhoDente(36, 33, (mm) => mm, true);
    expect(d.implante).toBe(true);
    expect(d.raizes).toHaveLength(1);
  });
});
