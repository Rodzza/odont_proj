import { describe, expect, it } from 'vitest';
import { acimaDe, avisoDoPlano, temRecurso, type MeuPlano } from './plano';

const base: MeuPlano = {
  plano: 'essencial',
  nome: 'Essencial',
  situacao: 'ativa',
  recursos: ['agenda', 'orcamentos'],
  fim_periodo: null,
  pode_gerenciar: true,
  pagamento_configurado: true,
  planos: [],
};

describe('plano', () => {
  it('libera só o que o plano tem', () => {
    expect(temRecurso(base, 'painel_financeiro')).toBe(false);
    expect(temRecurso({ ...base, recursos: ['painel_financeiro'] }, 'painel_financeiro')).toBe(true);
  });
  it('sem resposta do servidor não esconde nada', () => {
    expect(temRecurso(null, 'ortodontia')).toBe(true);
  });
  it('avisa atraso e suspensão', () => {
    expect(avisoDoPlano(base)).toBeNull();
    expect(avisoDoPlano({ ...base, situacao: 'suspensa' })).toMatch(/suspensa/);
    expect(avisoDoPlano({ ...base, situacao: 'atrasada' })).toMatch(/cartão/);
  });
  it('ordena os planos', () => {
    expect(acimaDe('clinica', 'essencial')).toBe(true);
    expect(acimaDe('essencial', 'profissional')).toBe(false);
  });
});
