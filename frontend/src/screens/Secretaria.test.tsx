import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Assistente } from './Secretaria';

function resposta(corpo: unknown, status = 200) {
  return Promise.resolve(new Response(JSON.stringify(corpo), { status, headers: { 'Content-Type': 'application/json' } }));
}

afterEach(() => vi.restoreAllMocks());

const PROPOSTA = { paciente_id: 7, paciente_nome: 'Maria da Silva', inicio: '2026-12-18T10:00', duracao_min: 30, procedimento: 'Limpeza' };

describe('Assistente (secretária)', () => {
  it('só marca na agenda depois que a pessoa confirma', async () => {
    const consultas: unknown[] = [];
    vi.spyOn(globalThis, 'fetch').mockImplementation((url, init) => {
      const u = String(url);
      if (u.endsWith('/ia/status')) return resposta({ ativa: true, busca: true });
      if (u.endsWith('/ia/secretaria')) return resposta({ resposta: 'Preparei, confirme no botão.', propostas: [PROPOSTA] });
      if (u.endsWith('/consultas') && init?.method === 'POST') {
        consultas.push(JSON.parse(String(init.body)));
        return resposta({ id: 1 }, 201);
      }
      return resposta({});
    });
    render(<Assistente />);
    await userEvent.type(await screen.findByLabelText('Mensagem'), 'Marca a Maria amanhã 10h limpeza');
    await userEvent.click(screen.getByRole('button', { name: 'Enviar' }));
    const botao = await screen.findByRole('button', { name: 'Confirmar e marcar' });
    expect(consultas).toHaveLength(0);
    await userEvent.click(botao);
    await waitFor(() => expect(consultas).toHaveLength(1));
    expect(consultas[0]).toMatchObject({ paciente_id: 7, inicio: '2026-12-18T10:00', duracao_min: 30, procedimento: 'Limpeza' });
    expect(await screen.findByText(/1 consulta marcada/)).toBeInTheDocument();
  });

  it('a secretária não vê a busca entre pacientes (lê prontuário)', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(() => resposta({ ativa: true, busca: true }));
    render(<Assistente secretaria />);
    await screen.findByLabelText('Mensagem');
    expect(screen.queryByRole('tab', { name: 'Busca entre pacientes' })).not.toBeInTheDocument();
  });
});
