import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Periodontograma } from './Periodontograma';

const json = (corpo: unknown, status = 200) => Promise.resolve(new Response(JSON.stringify(corpo), { status, headers: { 'Content-Type': 'application/json' } }));
const resumoVazio = { dentes_presentes: 32, sitios: 192, sangramento_pct: 0, placa_pct: 0, supuracao: 0, ps_media: null, nic_medio: null, ps_4_5: 0, ps_6_mais: 0 };
const exame = { id: 3, data: '2026-12-01', observacao: null, dentes: { '18': { ausente: true } }, autor: 'Dra. Ana', resumo: resumoVazio, criado_em: '', atualizado_em: '' };

describe('Periodontograma (interface)', () => {
  afterEach(() => vi.restoreAllMocks());

  it('digita a sondagem, avança para o próximo sítio, marca sangramento e salva', async () => {
    const puts: unknown[] = [];
    vi.spyOn(globalThis, 'fetch').mockImplementation((url, init) => {
      if (init?.method === 'PUT') {
        const corpo = JSON.parse(init.body as string);
        puts.push(corpo);
        return json({ ...exame, ...corpo });
      }
      return json(String(url).endsWith('/pacientes/7/periodontogramas') ? [exame] : exame);
    });
    const user = userEvent.setup();
    render(<Periodontograma pacienteId={7} />);

    expect(await screen.findByRole('textbox', { name: 'Dente 18, DV, profundidade de sondagem' })).toBeDisabled(); // ausente
    const ps = screen.getByRole('textbox', { name: 'Dente 17, DV, profundidade de sondagem' });
    await user.click(ps);
    await user.keyboard('5');
    expect(screen.getByRole('textbox', { name: 'Dente 17, V, profundidade de sondagem' })).toHaveFocus();
    expect(ps).toHaveClass('perio-ps4');

    await user.click(screen.getByRole('button', { name: 'Dente 17, DV, sangramento' }));
    expect(screen.getByRole('button', { name: 'Dente 17, DV, sangramento' })).toHaveAttribute('aria-pressed', 'true');

    await vi.waitFor(() => expect(puts.length).toBeGreaterThan(0), { timeout: 2000 });
    const ultimo = puts[puts.length - 1] as { dentes: Record<string, { sitios: Record<string, unknown> }> };
    expect(ultimo.dentes['17']!.sitios.DV).toEqual({ ps: 5, sangramento: true });
    expect(await screen.findByText('Salvo automaticamente')).toBeInTheDocument();
  });

  it('sem exame mostra o convite e cria um novo', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation((_u, init) => json(init?.method === 'POST' ? exame : []));
    const user = userEvent.setup();
    render(<Periodontograma pacienteId={7} />);
    expect(await screen.findByText('Nenhum exame periodontal ainda.')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: '+ Novo exame' }));
    expect(await screen.findByRole('button', { name: '01/12/2026' })).toHaveAttribute('aria-pressed', 'true');
  });
});
