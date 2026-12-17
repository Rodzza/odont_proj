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

  it('trocar de aba não quebra a tela nem apaga a conversa (scrollIntoView do Chrome devolve Promise)', async () => {
    const original = Element.prototype.scrollIntoView;
    // Chrome novo: scrollIntoView devolve uma Promise. Devolvida pelo efeito, quebrava o React.
    Element.prototype.scrollIntoView = (() => Promise.resolve()) as unknown as typeof original;
    vi.spyOn(globalThis, 'fetch').mockImplementation((url) => {
      const u = String(url);
      if (u.endsWith('/ia/status')) return resposta({ ativa: true, busca: true, indexados: 3 });
      if (u.endsWith('/ia/secretaria')) return resposta({ resposta: 'Amanhã tem 9h e 15h livres.', propostas: [] });
      return resposta({});
    });
    try {
      render(<Assistente />);
      await userEvent.type(await screen.findByLabelText('Mensagem'), 'horários amanhã');
      await userEvent.click(screen.getByRole('button', { name: 'Enviar' }));
      expect(await screen.findByText('Amanhã tem 9h e 15h livres.')).toBeInTheDocument();
      await userEvent.click(screen.getByRole('tab', { name: 'Busca entre pacientes' }));
      expect(await screen.findByLabelText('Pergunta sobre os pacientes')).toBeVisible();
      await userEvent.click(screen.getByRole('tab', { name: 'Secretária' }));
      expect(screen.getByText('Amanhã tem 9h e 15h livres.')).toBeVisible();
    } finally {
      Element.prototype.scrollIntoView = original;
    }
  });

  it('servidor fora do ar: mostra aviso, não tela branca', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(() => Promise.reject(new TypeError('Failed to fetch')));
    render(<Assistente />);
    expect(await screen.findByText(/A secretária com IA ainda não está ligada/)).toBeVisible();
    await userEvent.click(screen.getByRole('tab', { name: 'Busca entre pacientes' }));
    expect(await screen.findByText(/A busca entre pacientes ainda não está ligada/)).toBeVisible();
  });

  it('busca mostra os pacientes e abre a ficha', async () => {
    const abrir = vi.fn();
    vi.spyOn(globalThis, 'fetch').mockImplementation((url) => {
      const u = String(url);
      if (u.endsWith('/ia/status')) return resposta({ ativa: true, busca: true, indexados: 12 });
      if (u.endsWith('/ia/busca'))
        return resposta({
          resposta: 'A Maria tem alergia a dipirona.',
          sem_informacao: false,
          pacientes: [{ paciente_id: 7, nome: 'Maria da Silva', motivo: 'Alergia a dipirona na anamnese', fontes: ['t1'] }],
          trechos: [{ id: 't1', paciente_id: 7, paciente_nome: 'Maria da Silva', origem: 'anamnese', texto: 'Alergias: dipirona', similaridade: 0.81 }],
        });
      return resposta({});
    });
    render(<Assistente aoAbrirPaciente={abrir} />);
    await userEvent.click(await screen.findByRole('tab', { name: 'Busca entre pacientes' }));
    await userEvent.click(screen.getByRole('button', { name: 'Quem tem alergia a algum medicamento?' }));
    expect(await screen.findByText('A Maria tem alergia a dipirona.')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Abrir ficha' }));
    expect(abrir).toHaveBeenCalledWith(7);
  });

  it('busca sem nada indexado oferece colocar os prontuários na busca', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation((url) => {
      const u = String(url);
      if (u.endsWith('/ia/status')) return resposta({ ativa: true, busca: true, indexados: 0 });
      if (u.endsWith('/ia/reindexar')) return resposta({ indexados: 4 });
      return resposta({});
    });
    render(<Assistente />);
    await userEvent.click(await screen.findByRole('tab', { name: 'Busca entre pacientes' }));
    await userEvent.click(screen.getByRole('button', { name: 'Colocar os prontuários na busca' }));
    expect(await screen.findByText('4 registros colocados na busca.')).toBeInTheDocument();
  });

  it('clique duplo numa sugestão manda uma mensagem só', async () => {
    let chamadas = 0;
    vi.spyOn(globalThis, 'fetch').mockImplementation((url) => {
      const u = String(url);
      if (u.endsWith('/ia/status')) return resposta({ ativa: true, busca: true, indexados: 1 });
      if (u.endsWith('/ia/secretaria')) {
        chamadas++;
        return resposta({ resposta: 'Ok.', propostas: [] });
      }
      return resposta({});
    });
    render(<Assistente />);
    await userEvent.dblClick(await screen.findByRole('button', { name: 'Quais horários livres tem amanhã?' }));
    expect(await screen.findByText('Ok.')).toBeInTheDocument();
    expect(chamadas).toBe(1);
  });

  it('reindexar sem nada colocado avisa como erro, não como sucesso', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation((url) => {
      const u = String(url);
      if (u.endsWith('/ia/status')) return resposta({ ativa: true, busca: true, indexados: 0 });
      if (u.endsWith('/ia/reindexar')) return resposta({ indexados: 0 });
      return resposta({});
    });
    render(<Assistente />);
    await userEvent.click(await screen.findByRole('tab', { name: 'Busca entre pacientes' }));
    await userEvent.click(screen.getByRole('button', { name: 'Colocar os prontuários na busca' }));
    expect(await screen.findByText(/Nada foi colocado na busca agora/)).toBeInTheDocument();
  });
});
