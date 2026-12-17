import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { salvarSessao } from '../lib/api';
import { Financeiro } from './Financeiro';

function resposta(corpo: unknown, status = 200) {
  return Promise.resolve(new Response(JSON.stringify(corpo), { status, headers: { 'Content-Type': 'application/json' } }));
}

const ontem = new Date(Date.now() - 86400000).toISOString().slice(0, 10);
const RESUMO = {
  recebido_periodo: 0, a_receber: 15000, atrasado: 15000, por_forma: {},
  contas: [{ id: 9, orcamento_id: 1, numero: 1, valor: 15000, vencimento: ontem, pago_em: null, forma: null, cancelada: false,
    paciente_id: 3, paciente_nome: 'Maria Souza', paciente_telefone: '91988887777', total_parcelas: 2 }],
};

function servidor(liberado: boolean) {
  vi.spyOn(globalThis, 'fetch').mockImplementation((url) => {
    const u = String(url);
    if (u.includes('/permissoes/secretaria')) return resposta({ altera_financeiro: liberado });
    if (u.includes('/financeiro')) return resposta(RESUMO);
    return resposta([]);
  });
}

/** Com o painel do mês (plano Profissional) a tela abre no Painel; as contas ficam na aba ao lado. */
async function abrirContas() {
  const aba = screen.queryByRole('tab', { name: 'Contas a receber' });
  if (aba) await userEvent.click(aba);
}

afterEach(() => {
  vi.restoreAllMocks();
  salvarSessao(null);
});

describe('Financeiro e a secretária', () => {
  it('sem autorização: vê quem deve e lembra no WhatsApp, mas não recebe', async () => {
    salvarSessao({ token: 't', nome: 'Carla', clinica: 'Sorriso', papel: 'secretaria' });
    servidor(false);
    render(<Financeiro clinica="Sorriso" painel={false} materiais={false} />);
    await abrirContas();
    expect(await screen.findByText('Maria Souza')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Lembrar no WhatsApp' })).toHaveAttribute('href', expect.stringContaining('wa.me/5591988887777'));
    expect(await screen.findByText(/precisa de autorização do dentista/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Receber' })).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/Secretária pode alterar valores/)).not.toBeInTheDocument();
  });

  it('com autorização do dentista: a secretária recebe', async () => {
    salvarSessao({ token: 't', nome: 'Carla', clinica: 'Sorriso', papel: 'secretaria' });
    servidor(true);
    render(<Financeiro clinica="Sorriso" painel={false} materiais={false} />);
    await abrirContas();
    expect(await screen.findByRole('button', { name: 'Receber' })).toBeInTheDocument();
  });

  it('o dentista vê a chave para liberar a secretária', async () => {
    salvarSessao({ token: 't', nome: 'Dra. Ana', clinica: 'Sorriso', papel: 'dentista' });
    servidor(false);
    render(<Financeiro clinica="Sorriso" painel={false} materiais={false} />);
    expect(await screen.findByRole('checkbox', { name: /Secretária pode alterar valores/ })).not.toBeChecked();
  });
});
