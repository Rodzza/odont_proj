import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MenuLateral } from './MenuLateral';

/** Simula a largura da tela respondendo às media queries do menu. */
function largura(px: number) {
  vi.stubGlobal('matchMedia', (q: string) => {
    const min = /min-width:\s*(\d+)/.exec(q);
    const max = /max-width:\s*(\d+)/.exec(q);
    const matches = (!min || px >= Number(min[1])) && (!max || px <= Number(max[1]));
    return { matches, media: q, addEventListener: () => {}, removeEventListener: () => {} };
  });
}

const props = { aba: 'agenda' as const, nome: 'Dra. Ana Souza', clinica: 'Consultório Sorriso' };

describe('MenuLateral', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('no computador recolhe para só ícones e lembra a escolha', async () => {
    largura(1280);
    const user = userEvent.setup();
    const { unmount } = render(<MenuLateral {...props} onAba={() => {}} onSair={() => {}} />);
    const nav = screen.getByRole('navigation', { name: 'Menu principal' });
    expect(nav).not.toHaveAttribute('data-recolhido');
    await user.click(screen.getByRole('button', { name: 'Recolher menu' }));
    expect(nav).toHaveAttribute('data-recolhido');
    // Os nomes continuam acessíveis mesmo recolhido.
    expect(screen.getByRole('button', { name: 'Pacientes' })).toHaveAttribute('title', 'Pacientes');
    unmount();
    render(<MenuLateral {...props} onAba={() => {}} onSair={() => {}} />);
    expect(screen.getByRole('button', { name: 'Expandir menu' })).toHaveAttribute('aria-expanded', 'false');
  });

  it('no tablet em pé abre por cima, fecha ao escolher e com Esc', async () => {
    largura(800);
    const user = userEvent.setup();
    const onAba = vi.fn();
    render(<MenuLateral {...props} onAba={onAba} onSair={() => {}} />);
    const nav = screen.getByRole('navigation', { name: 'Menu principal' });
    expect(nav).toHaveAttribute('data-recolhido');
    await user.click(screen.getByRole('button', { name: 'Expandir menu' }));
    expect(nav).toHaveAttribute('data-sobreposto');
    await user.click(screen.getByRole('button', { name: 'Financeiro' }));
    expect(onAba).toHaveBeenCalledWith('financeiro');
    expect(nav).not.toHaveAttribute('data-sobreposto');
    await user.click(screen.getByRole('button', { name: 'Expandir menu' }));
    await user.keyboard('{Escape}');
    expect(nav).not.toHaveAttribute('data-sobreposto');
  });

  it('no celular o menu dá acesso ao Sair', async () => {
    largura(390);
    const user = userEvent.setup();
    const onSair = vi.fn();
    render(<MenuLateral {...props} onAba={() => {}} onSair={onSair} />);
    await user.click(screen.getByRole('button', { name: 'Abrir menu' }));
    await user.click(screen.getByRole('button', { name: 'Sair' }));
    expect(onSair).toHaveBeenCalled();
  });
});
