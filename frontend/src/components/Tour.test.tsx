import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { passosDoTour, PASSOS_TOUR } from '../lib/ajuda';
import { Tour } from './Tour';

describe('Tour', () => {
  it('anda pelos passos e termina em "Começar a usar"', async () => {
    const fim = vi.fn();
    const user = userEvent.setup();
    render(<Tour passos={PASSOS_TOUR} aoTerminar={fim} />);
    expect(screen.getByRole('dialog', { name: 'Bem-vindo ao DentFlow' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Mostrar' }));
    expect(screen.getByRole('heading', { name: 'Agenda' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Voltar' }));
    expect(screen.getByRole('heading', { name: 'Bem-vindo ao DentFlow' })).toBeInTheDocument();
    for (let i = 0; i < PASSOS_TOUR.length - 1; i++) await user.click(screen.getByRole('button', { name: /Mostrar|Próximo/ }));
    expect(screen.queryByRole('button', { name: 'Pular tour' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Começar a usar' }));
    expect(fim).toHaveBeenCalledOnce();
  });

  it('pular ou Esc fecham o tour', async () => {
    const fim = vi.fn();
    const user = userEvent.setup();
    render(<Tour passos={PASSOS_TOUR} aoTerminar={fim} />);
    await user.keyboard('{Escape}');
    await user.click(screen.getByRole('button', { name: 'Pular tour' }));
    expect(fim).toHaveBeenCalledTimes(2);
  });

  it('o passo do botão de upgrade só entra para quem vê o botão', () => {
    expect(passosDoTour(false).some((p) => p.alvo === 'upgrade')).toBe(false);
    const com = passosDoTour(true);
    expect(com[com.length - 2].alvo).toBe('upgrade');
    expect(com[com.length - 1].alvo).toBe('ajuda');
  });
});
