import { describe, expect, it } from 'vitest';
import { situacaoTermo, type Assinatura } from './assinatura';

const a = { id: 1 } as Assinatura;

describe('situacaoTermo', () => {
  it('diferencia pendente, assinado e substituído', () => {
    expect(situacaoTermo({ assinatura: null, substituido_por: null })).toEqual({ rotulo: 'Aguardando assinatura', tipo: 'pendente' });
    expect(situacaoTermo({ assinatura: a, substituido_por: null })).toEqual({ rotulo: 'Assinado', tipo: 'ok' });
    expect(situacaoTermo({ assinatura: null, substituido_por: 9 }).tipo).toBe('antigo');
    expect(situacaoTermo({ assinatura: a, substituido_por: 9 }).rotulo).toBe('Assinado · substituído');
  });
});
