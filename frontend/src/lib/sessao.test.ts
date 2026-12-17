import { describe, expect, it } from 'vitest';
import { lerSessao, salvarSessao } from './api';

const s = { token: 't', nome: 'Dra. Ana', clinica: 'Sorriso' };

describe('sessão', () => {
  it('fica só na aba (sessionStorage), nunca no localStorage compartilhado', () => {
    salvarSessao(s);
    expect(lerSessao()).toEqual(s);
    expect(sessionStorage.getItem('odonto.sessao')).not.toBeNull();
    expect(localStorage.getItem('odonto.sessao')).toBeNull();
  });

  it('aba nova (sem sessionStorage) cai no login mesmo com sessão antiga no localStorage', () => {
    localStorage.setItem('odonto.sessao', JSON.stringify(s));
    expect(lerSessao()).toBeNull();
  });

  it('sair apaga a sessão', () => {
    salvarSessao(s);
    salvarSessao(null);
    expect(lerSessao()).toBeNull();
  });
});
