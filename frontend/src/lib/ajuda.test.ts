import { describe, expect, it } from 'vitest';
import { GUIA, PASSOS_TOUR, taxaFaltas, tempo } from './ajuda';
import { mostraUpgrade, recursosBloqueados, type MeuPlano } from './plano';

const plano = (p: Partial<MeuPlano>): MeuPlano => ({
  plano: 'essencial', nome: 'Essencial', situacao: 'ativa', recursos: [], fim_periodo: null,
  pode_gerenciar: true, pagamento_configurado: true, planos: [], ...p,
});

describe('ajuda', () => {
  it('tempo poupado em horas e minutos', () => {
    expect(tempo(45)).toBe('45 min');
    expect(tempo(120)).toBe('2 h');
    expect(tempo(135)).toBe('2 h 15 min');
  });

  it('taxa de faltas', () => {
    expect(taxaFaltas({ consultas: 0, faltas: 0 })).toBeNull();
    expect(taxaFaltas({ consultas: 40, faltas: 3 })).toBe(8);
  });

  it('tour aponta para itens do menu e o guia cobre todas as abas', () => {
    expect(PASSOS_TOUR.filter((p) => p.alvo).map((p) => p.alvo)).toEqual(['agenda', 'pacientes', 'financeiro', 'plano', 'ajuda']);
    expect(GUIA.map((g) => g.id)).toEqual(expect.arrayContaining(['agenda', 'pacientes', 'prontuario', 'orcamentos', 'financeiro', 'plano']));
  });
});

describe('convites de upgrade', () => {
  it('botão de upgrade só para planos pagos abaixo do Clínica', () => {
    expect(mostraUpgrade(null)).toBe(false);
    expect(mostraUpgrade(plano({ plano: 'essencial' }))).toBe(true);
    expect(mostraUpgrade(plano({ plano: 'profissional' }))).toBe(true);
    expect(mostraUpgrade(plano({ plano: 'clinica' }))).toBe(false);
    expect(mostraUpgrade(plano({ plano: 'fundador' }))).toBe(false); // fundador já tem tudo
    expect(mostraUpgrade(plano({ plano: 'essencial', situacao: 'suspensa' }))).toBe(false);
  });

  it('recursos bloqueados são os que o plano não tem', () => {
    const prof = plano({ plano: 'profissional', recursos: ['painel_financeiro', 'materiais', 'lembrete_whatsapp', 'precisa_atencao'] });
    expect(recursosBloqueados(prof)).toEqual(['ortodontia', 'implantodontia', 'ia']);
    expect(recursosBloqueados(null)).toEqual([]);
  });
});
