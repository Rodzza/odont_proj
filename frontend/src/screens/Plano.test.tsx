import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { MeuPlano } from '../lib/plano';
import { Plano } from './Plano';

const resposta = (status: number, corpo: unknown) =>
  Promise.resolve(new Response(JSON.stringify(corpo), { status, headers: { 'Content-Type': 'application/json' } }));

/** Responde /ajuda/valor com um mês vazio e o resto com `outra`. */
const porUrl = (outra: () => Promise<Response>) => (url: RequestInfo | URL) =>
  String(url).includes('/ajuda/valor') ? resposta(200, VAZIO) : outra();
const VAZIO = { mes: '2026-12', consultas: 0, confirmadas: 0, faltas: 0, pacientes_novos: 0, recebido: 0, pagamentos: 0, orcamentos_aprovados: 0, valor_aprovado: 0, minutos_poupados: 0 };

const venda = (codigo: 'essencial' | 'profissional' | 'clinica', nome: string, preco: number) => ({
  codigo, nome, preco, dentistas: 1, secretarias: 1, destaques: [`Destaque ${nome}`], para_quem: `Para quem ${nome}`, disponivel: true,
});
const base: MeuPlano = {
  plano: 'fundador',
  nome: 'Fundador',
  situacao: 'ativa',
  recursos: [],
  fim_periodo: null,
  pode_gerenciar: false,
  pagamento_configurado: true,
  planos: [venda('essencial', 'Essencial', 12900), venda('profissional', 'Profissional', 21900), venda('clinica', 'Clínica', 34900)],
};

describe('Plano (interface)', () => {
  afterEach(() => vi.restoreAllMocks());

  it('mostra os três planos com preço', () => {
    render(<Plano plano={base} aoMudar={() => {}} retorno="" />);
    expect(screen.getByRole('heading', { name: 'Essencial' })).toBeInTheDocument();
    expect(screen.getByText(/219,00/)).toBeInTheDocument();
    expect(screen.getByText(/349,00/)).toBeInTheDocument();
    expect(screen.getByText(/Conta fundadora/)).toBeInTheDocument();
  });

  it('assinar leva para a página de pagamento', async () => {
    const fetch = vi.spyOn(globalThis, 'fetch').mockImplementation(porUrl(() => resposta(200, { url: 'https://checkout.stripe.com/x', mensagem: '' })));
    const assign = vi.fn();
    vi.spyOn(window, 'location', 'get').mockReturnValue({ ...window.location, assign });
    render(<Plano plano={base} aoMudar={() => {}} retorno="" />);
    await userEvent.setup().click(screen.getByRole('button', { name: 'Assinar Profissional' }));
    await vi.waitFor(() => expect(assign).toHaveBeenCalledWith('https://checkout.stripe.com/x'));
    const checkout = fetch.mock.calls.find((c) => String(c[0]).includes('/plano/checkout'));
    expect(JSON.parse(String(checkout?.[1]?.body))).toEqual({ plano: 'profissional' });
  });

  it('quem já assina confirma antes de trocar', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(porUrl(() => resposta(200, { url: null, mensagem: 'Pronto: agora você está no plano Clínica.' })));
    const aoMudar = vi.fn();
    const user = userEvent.setup();
    render(<Plano plano={{ ...base, plano: 'essencial', nome: 'Essencial', pode_gerenciar: true }} aoMudar={aoMudar} retorno="" />);
    expect(screen.getByRole('button', { name: 'Plano atual' })).toBeDisabled();
    await user.click(screen.getByRole('button', { name: 'Mudar para Clínica' }));
    await user.click(screen.getByRole('button', { name: 'Confirmar mudança' }));
    expect(await screen.findByText(/agora você está no plano Clínica/)).toBeInTheDocument();
    expect(aoMudar).toHaveBeenCalled();
  });

  it('sem Stripe configurada não deixa assinar', () => {
    render(<Plano plano={{ ...base, pagamento_configurado: false, planos: base.planos.map((p) => ({ ...p, disponivel: false })) }} aoMudar={() => {}} retorno="" />);
    expect(screen.getByRole('button', { name: 'Assinar Essencial' })).toBeDisabled();
  });

  it('mostra o que o plano de cima libera e para quem é cada plano', () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(porUrl(() => resposta(200, {})));
    render(<Plano plano={{ ...base, plano: 'essencial', nome: 'Essencial', recursos: ['agenda'] }} aoMudar={() => {}} retorno="" />);
    expect(screen.getByText('Para quem Profissional')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Painel do mês' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'IA no prontuário' })).toBeInTheDocument();
  });

  it('mostra o valor entregue no mês', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(() =>
      resposta(200, { ...VAZIO, consultas: 40, confirmadas: 30, faltas: 2, pagamentos: 10, recebido: 450000, minutos_poupados: 190 }),
    );
    render(<Plano plano={base} aoMudar={() => {}} retorno="" />);
    expect(await screen.findByText(/no seu consultório em dezembro/)).toBeInTheDocument();
    expect(screen.getByText('5%')).toBeInTheDocument();
    expect(screen.getByText('3 h 10 min')).toBeInTheDocument();
  });
});
