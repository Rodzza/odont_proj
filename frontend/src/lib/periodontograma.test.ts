import { describe, expect, it } from 'vitest';
import { comSitio, deveAvancar, furcasDe, lerMm, nic, proximoGrau, resumo, sitiosNaTela } from './periodontograma';

describe('periodontograma (regras)', () => {
  it('distal fica do lado de fora da arcada na tela', () => {
    expect(sitiosNaTela(16, 'vestibular')).toEqual(['DV', 'V', 'MV']);
    expect(sitiosNaTela(26, 'vestibular')).toEqual(['MV', 'V', 'DV']);
    expect(sitiosNaTela(46, 'lingual')).toEqual(['DL', 'L', 'ML']);
    expect(sitiosNaTela(36, 'lingual')).toEqual(['ML', 'L', 'DL']);
  });

  it('furca só onde existe', () => {
    expect(furcasDe(16, 'vestibular')).toEqual(['V']);
    expect(furcasDe(16, 'lingual')).toEqual(['M', 'D']);
    expect(furcasDe(36, 'lingual')).toEqual(['L']);
    expect(furcasDe(14, 'lingual')).toEqual(['M', 'D']);
    expect(furcasDe(44, 'lingual')).toEqual([]);
    expect(furcasDe(11, 'vestibular')).toEqual([]);
  });

  it('NIC = PS + MG e graus em ciclo', () => {
    expect(nic({ ps: 5, mg: 2 })).toBe(7);
    expect(nic({ ps: 3, mg: -2 })).toBe(1);
    expect(nic({ ps: 3 })).toBe(3);
    expect(nic({ mg: 2 })).toBeNull();
    expect([undefined, 0, 1, 2, 3].map(proximoGrau)).toEqual([0, 1, 2, 3, null]);
  });

  it('lê milímetros e decide quando avançar', () => {
    expect(lerMm('', false)).toBeNull();
    expect(lerMm('4', false)).toBe(4);
    expect(lerMm('-2', true)).toBe(-2);
    expect(lerMm('-', true)).toBeUndefined();
    expect(lerMm('-2', false)).toBeUndefined();
    expect(lerMm('25', false)).toBeUndefined();
    expect(['3', '0', '12', '-3'].every(deveAvancar)).toBe(true);
    expect(['1', '-', '-1', ''].some(deveAvancar)).toBe(false);
  });

  it('resumo igual ao do servidor', () => {
    let d = comSitio({}, 16, 'MV', { ps: 6, mg: 2, sangramento: true, supuracao: true });
    d = comSitio(d, 16, 'V', { ps: 4, mg: 0, placa: true });
    d = comSitio(d, 16, 'DV', { ps: 2, mg: -1 });
    d = comSitio(d, 11, 'V', { ps: 3, sangramento: true });
    d = { ...d, 48: { ausente: true } };
    const r = resumo(d);
    expect(r.dentes_presentes).toBe(31);
    expect(r.sangramento_pct).toBe(1.1);
    expect(r.placa_pct).toBe(0.5);
    expect(r.ps_media).toBe(3.8);
    expect(r.nic_medio).toBe(4);
    expect([r.ps_4_5, r.ps_6_mais, r.supuracao]).toEqual([1, 1, 1]);
  });
});
