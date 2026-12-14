import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  _limparOpcionais, aceitarTudo, lerEscolha, lerPreferencia, pode, recusarOpcionais, registrarOpcional, salvarEscolha, salvarPreferencia,
} from './consentimento';

afterEach(() => _limparOpcionais());

describe('consentimento de cookies', () => {
  it('antes de escolher, nada opcional roda e nada é permitido', () => {
    const carregar = vi.fn();
    registrarOpcional('estatisticas', 'analytics-de-teste', carregar);
    expect(lerEscolha()).toBeNull();
    expect(pode('estatisticas')).toBe(false);
    expect(pode('preferencias')).toBe(false);
    expect(carregar).not.toHaveBeenCalled();
  });

  it('recusar mantém os opcionais desligados', () => {
    const carregar = vi.fn();
    registrarOpcional('estatisticas', 'analytics-de-teste', carregar);
    recusarOpcionais();
    expect(lerEscolha()).toMatchObject({ preferencias: false, estatisticas: false });
    expect(carregar).not.toHaveBeenCalled();
  });

  it('aceitar carrega o opcional uma vez só', () => {
    const carregar = vi.fn();
    registrarOpcional('estatisticas', 'analytics-de-teste', carregar);
    aceitarTudo();
    aceitarTudo();
    expect(carregar).toHaveBeenCalledTimes(1);
  });

  it('escolha de versão antiga não vale: o aviso aparece de novo', () => {
    localStorage.setItem('dentflow.consentimento', JSON.stringify({ versao: '2000-01-01', em: '', preferencias: true, estatisticas: true }));
    expect(lerEscolha()).toBeNull();
  });

  it('preferência de tela só fica guardada de vez com aceite', () => {
    salvarPreferencia('odonto.visao', 'anatomico');
    expect(localStorage.getItem('odonto.visao')).toBeNull();
    expect(lerPreferencia('odonto.visao')).toBe('anatomico');

    salvarEscolha({ preferencias: true, estatisticas: false });
    salvarPreferencia('odonto.visao', 'geometrico');
    expect(localStorage.getItem('odonto.visao')).toBe('geometrico');

    // Recusou depois: o que estava guardado de vez sai do localStorage
    recusarOpcionais();
    expect(localStorage.getItem('odonto.visao')).toBeNull();
    expect(lerPreferencia('odonto.visao')).toBe('geometrico');
  });
});
