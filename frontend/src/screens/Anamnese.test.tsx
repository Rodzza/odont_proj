import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { OCLUSAO, SAUDE } from '../lib/anamnese';
import { Anamnese } from './Anamnese';

const json = (corpo: unknown, status = 200) => Promise.resolve(new Response(JSON.stringify(corpo), { status, headers: { 'Content-Type': 'application/json' } }));
const VAZIA = { saude: {}, oclusao: {}, doencas: [], alertas: [], atualizado_em: null };

describe('Anamnese (ficha padrão)', () => {
  afterEach(() => vi.restoreAllMocks());

  it('mostra todas as perguntas de saúde e de oclusão da ficha', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(() => json(VAZIA));
    render(<Anamnese pacienteId={3} onSalvo={() => {}} />);
    for (const [, rotulo] of [...SAUDE, ...OCLUSAO]) {
      expect(await screen.findByRole('radiogroup', { name: rotulo })).toBeInTheDocument();
    }
    expect(screen.getByRole('radiogroup', { name: 'Sua pressão é' })).toBeInTheDocument();
    expect(screen.getByRole('radiogroup', { name: 'Usa fio dental?' })).toBeInTheDocument();
  });

  it('responde sim / não sei e salva no servidor', async () => {
    const puts: string[] = [];
    vi.spyOn(globalThis, 'fetch').mockImplementation((_u, init) => {
      if (init?.method === 'PUT') {
        puts.push(init.body as string);
        return json({ ...JSON.parse(init.body as string), alertas: ['Gestante (10 semanas)'] });
      }
      return json(VAZIA);
    });
    const onSalvo = vi.fn();
    const user = userEvent.setup();
    render(<Anamnese pacienteId={3} onSalvo={onSalvo} />);
    await user.click(within(await screen.findByRole('radiogroup', { name: 'Gestante?' })).getByRole('radio', { name: 'Sim' }));
    await user.type(screen.getByLabelText('Semanas'), '10');
    await user.click(within(screen.getByRole('radiogroup', { name: 'É portador de marcapasso' })).getByRole('radio', { name: 'Não sei' }));
    await user.click(within(screen.getByRole('radiogroup', { name: 'Tem muita dor de cabeça?' })).getByRole('radio', { name: 'Sim' }));
    await user.click(within(screen.getByRole('radiogroup', { name: 'Sua pressão é' })).getByRole('radio', { name: 'Controlada com medicamento' }));
    await user.click(screen.getByRole('button', { name: 'Salvar anamnese' }));
    expect(await screen.findByRole('status')).toHaveTextContent('Anamnese salva.');
    const corpo = JSON.parse(puts[0]);
    expect(corpo).toMatchObject({ gestante: 'sim', gestante_semanas: 10, pressao: 'controlada', saude: { marcapasso: 'nao_sei' }, oclusao: { dor_cabeca: 'sim' } });
    expect(corpo).not.toHaveProperty('alertas');
    expect(onSalvo).toHaveBeenCalledWith(expect.objectContaining({ alertas: ['Gestante (10 semanas)'] }));
  });
});
