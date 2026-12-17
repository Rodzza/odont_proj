import { describe, expect, it } from 'vitest';
import type { Procedimento } from './api';
import { lerQtd, procDaTabela } from './gestao';

const p = (id: number, nome: string, ativo = true): Procedimento => ({ id, nome, valor: 0, ativo, sugere: null });
const tabela = [p(1, 'Tratamento de canal'), p(2, 'Limpeza (profilaxia)'), p(3, 'Restauração em resina'), p(4, 'Coroa', false)];

describe('procDaTabela', () => {
  it('casa o nome da agenda com a tabela de preços', () => {
    expect(procDaTabela('Canal', tabela)?.id).toBe(1);
    expect(procDaTabela('limpeza', tabela)?.id).toBe(2);
    expect(procDaTabela('Restauracao', tabela)?.id).toBe(3);
  });
  it('ignora inativos, textos curtos e o que não está na tabela', () => {
    expect(procDaTabela('Coroa', tabela)).toBeNull();
    expect(procDaTabela('ab', tabela)).toBeNull();
    expect(procDaTabela('Retorno', tabela)).toBeNull();
  });
});

describe('lerQtd', () => {
  it('aceita vírgula ou ponto como decimal (antes "0.5" virava 5)', () => {
    expect(lerQtd('0,5')).toBe(0.5);
    expect(lerQtd('0.5')).toBe(0.5);
    expect(lerQtd('1.234,5')).toBe(1234.5);
    expect(lerQtd('2')).toBe(2);
    expect(lerQtd('')).toBeNull();
    expect(lerQtd('abc')).toBeNull();
  });
});
