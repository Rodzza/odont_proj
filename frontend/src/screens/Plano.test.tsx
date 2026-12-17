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
    expect(screen.getAllByText(/219,00/).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/349,00/).length).toBeGreaterThan(0);
    expect(screen.getByText(/Conta fundadora/)).toBeInTheDocument();
  });

  it('assinar leva para a página de pagamento', async () => {
    const fetch = vi.spyOn(globalThis, 'fetch').mockImplementation(porUrl(() => resposta(200, { url: 'https://checkout.stripe.com/x', mensagem: '' })));
    const assign = vi.fn();
    vi.spyOn(window, 'location', 'get').mockReturnValue({ ...window.location, assign });
    render(<Plano plano={base} aoMudar={() => {}} retorno="" />);
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'Assinar Profissional' }));
    // Antes de pagar: valor total, renovação automática e como cancelar, com aceite desmarcado
    const caixa = screen.getByRole('group', { name: 'Confirmar assinatura' });
    expect(caixa).toHaveTextContent(/Valor total: R\$\s?219,00 hoje/);
    expect(caixa).toHaveTextContent(/Renova automaticamente todo mês/);
    expect(caixa).toHaveTextContent(/Cancele quando quiser/);
    const aceite = screen.getByRole('checkbox', { name: /Li e concordo/ });
    expect(aceite).not.toBeChecked();
    expect(screen.getByRole('button', { name: 'Ir para o pagamento' })).toBeDisabled();
    expect(fetch.mock.calls.some((c) => String(c[0]).includes('/plano/checkout'))).toBe(false);
    await user.click(aceite);
    await user.click(screen.getByRole('button', { name: 'Ir para o pagamento' }));
    await vi.waitFor(() => expect(assign).toHaveBeenCalledWith('https://checkout.stripe.com/x'));
    const checkout = fetch.mock.calls.find((c) => String(c[0]).includes('/plano/checkout'));
    expect(JSON.parse(String(checkout?.[1]?.body))).toEqual({ plano: 'profissional', aceite_condicoes: true });
  });

  it('quem já assina confirma antes de trocar', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(porUrl(() => resposta(200, { url: null, mensagem: 'Pronto: agora você está no plano Clínica.' })));
    const aoMudar = vi.fn();
    const user = userEvent.setup();
    render(<Plano plano={{ ...base, plano: 'essencial', nome: 'Essencial', pode_gerenciar: true }} aoMudar={aoMudar} retorno="" />);
    expect(screen.getByRole('button', { name: 'Plano atual' })).toBeDisabled();
    await user.click(screen.getByRole('button', { name: 'Mudar para Clínica' }));
    await user.click(screen.getByRole('checkbox', { name: /Li e concordo/ }));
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

  const pagante: MeuPlano = { ...base, plano: 'essencial', nome: 'Essencial', pode_gerenciar: true, fim_periodo: '2027-01-14T12:00:00Z' };

  it('mostra Pix e cartão separados e a renovação com data e valor', () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(porUrl(() => resposta(200, [])));
    render(<Plano plano={pagante} aoMudar={() => {}} retorno="" />);
    const formas = screen.getByRole('region', { name: 'Formas de pagamento' });
    expect(formas).toHaveTextContent(/Cartão de crédito.*Aceito/);
    expect(formas).toHaveTextContent(/Pix.*Ainda não aceitamos/);
    expect(screen.getByText(/Renova automaticamente em 14\/01\/2027 por/)).toBeInTheDocument();
    expect(screen.getAllByText(/Total cobrado: R\$\s?129,00 por mês/).length).toBe(1);
  });

  it('cancelar fica ao lado e é um clique de confirmação, sem retenção', async () => {
    const fetch = vi.spyOn(globalThis, 'fetch').mockImplementation((url) =>
      String(url).includes('/plano/cancelar')
        ? resposta(200, { url: null, mensagem: 'Assinatura cancelada. Você usa normalmente até 14/01/2027 e não será cobrado de novo.' })
        : porUrl(() => resposta(200, []))(url),
    );
    const user = userEvent.setup();
    render(<Plano plano={pagante} aoMudar={() => {}} retorno="" />);
    await user.click(screen.getByRole('button', { name: 'Cancelar assinatura' }));
    expect(screen.getByRole('group', { name: 'Confirmar cancelamento' })).toHaveTextContent(/não será cobrado de novo/);
    await user.click(screen.getByRole('button', { name: 'Confirmar cancelamento' }));
    expect(await screen.findByText(/Assinatura cancelada/)).toBeInTheDocument();
    expect(fetch.mock.calls.filter((c) => String(c[0]).includes('/plano/cancelar'))).toHaveLength(1);
  });

  it('cancelamento agendado mostra até quando usa e deixa desfazer', () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(porUrl(() => resposta(200, [])));
    render(<Plano plano={{ ...pagante, cancelamento_agendado: true, cancela_em: '2027-01-14T12:00:00Z' }} aoMudar={() => {}} retorno="" />);
    expect(screen.getByText(/Cancelada: você usa até/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Desfazer cancelamento' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Cancelar assinatura' })).toBeNull();
  });

  it('pedido de reembolso vira protocolo', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation((url, init) =>
      String(url).includes('/plano/reembolso') && init?.method === 'POST'
        ? resposta(201, { id: 7, motivo: 'Desisti da assinatura', situacao: 'aberto', criado_em: '2026-12-14T12:00:00Z' })
        : porUrl(() => resposta(200, []))(url),
    );
    const user = userEvent.setup();
    render(<Plano plano={pagante} aoMudar={() => {}} retorno="" />);
    await user.click(screen.getByRole('button', { name: 'Pedir reembolso' }));
    await user.type(screen.getByLabelText(/Conte o motivo/), 'Desisti da assinatura');
    await user.click(screen.getByRole('button', { name: 'Enviar pedido' }));
    expect(await screen.findByText(/Pedido nº 7 registrado/)).toBeInTheDocument();
  });

  it('secretária não vê botões de assinar nem cancelar', () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(porUrl(() => resposta(200, [])));
    render(<Plano plano={pagante} aoMudar={() => {}} retorno="" secretaria />);
    expect(screen.queryByRole('button', { name: /Assinar|Mudar para|Cancelar assinatura|Pedir reembolso/ })).toBeNull();
    expect(screen.getByText(/Só o dentista responsável/)).toBeInTheDocument();
  });
});
