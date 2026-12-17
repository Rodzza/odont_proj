import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { aceitarTudo } from '../lib/consentimento';
import { MenuLateral, type ItemMenu } from './MenuLateral';

const Icone = () => <svg aria-hidden="true" />;
const itens: ItemMenu<'agenda' | 'plano'>[] = [
  { id: 'agenda', rotulo: 'Agenda', Icone, celular: true },
  { id: 'plano', rotulo: 'Plano', Icone },
];
const props = { itens, aba: 'agenda' as const, marca: 'DentFlow', nome: 'Dra. Ana Beatriz Carvalho', clinica: 'Consultório Sorriso' };

afterEach(() => localStorage.clear());

describe('MenuLateral', () => {
  it('mostra iniciais, nome, consultório e o botão Sair', () => {
    const sair = vi.fn();
    render(<MenuLateral {...props} aoEscolher={() => {}} aoSair={sair} />);
    expect(screen.getByText('AC')).toBeTruthy();
    expect(screen.getByText('Dra. Ana Beatriz Carvalho')).toBeTruthy();
    expect(screen.getByText('Consultório Sorriso')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Sair' }));
    expect(sair).toHaveBeenCalled();
  });

  it('sem aceite de cookies de preferência, lembra só nesta aba', () => {
    render(<MenuLateral {...props} aoEscolher={() => {}} aoSair={() => {}} />);
    fireEvent.click(screen.getByRole('button', { name: 'Recolher menu' }));
    expect(localStorage.getItem('dentflow.menuRecolhido')).toBeNull();
    expect(sessionStorage.getItem('dentflow.menuRecolhido')).toBe('1');
  });

  it('recolhe só nos ícones e lembra a escolha', () => {
    aceitarTudo();
    render(<MenuLateral {...props} aoEscolher={() => {}} aoSair={() => {}} />);
    fireEvent.click(screen.getByRole('button', { name: 'Recolher menu' }));
    expect(screen.getByRole('navigation').hasAttribute('data-recolhido')).toBe(true);
    expect(localStorage.getItem('dentflow.menuRecolhido')).toBe('1');
    // Recolhido, os nomes continuam acessíveis (leitor de tela e dica ao passar o mouse)
    expect(screen.getByRole('button', { name: 'Plano' }).getAttribute('title')).toBe('Plano');
    fireEvent.click(screen.getByRole('button', { name: 'Expandir menu' }));
    expect(screen.getByRole('navigation').hasAttribute('data-recolhido')).toBe(false);
  });

  it('marca a tela atual e troca ao clicar', () => {
    const escolher = vi.fn();
    render(<MenuLateral {...props} aoEscolher={escolher} aoSair={() => {}} />);
    expect(screen.getByRole('button', { name: 'Agenda' }).getAttribute('aria-current')).toBe('page');
    fireEvent.click(screen.getByRole('button', { name: 'Plano' }));
    expect(escolher).toHaveBeenCalledWith('plano');
  });
});
