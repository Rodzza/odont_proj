import { describe, expect, it } from 'vitest';
import type { Procedimento } from './api';
import { procDaTabela } from './gestao';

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
