import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ProtecaoTela } from './ProtecaoTela';

afterEach(() => vi.restoreAllMocks());

let quebrar = true;
function Instavel() {
  if (quebrar) throw new Error('falhou');
  return <p>Tela ok</p>;
}

describe('ProtecaoTela', () => {
  it('mostra aviso em vez de tela branca e volta com "Tentar de novo"', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    quebrar = true;
    render(
      <ProtecaoTela chave="a">
        <Instavel />
      </ProtecaoTela>,
    );
    expect(screen.getByRole('alert')).toHaveTextContent('Esta tela teve um problema e não abriu.');
    quebrar = false;
    await userEvent.click(screen.getByRole('button', { name: 'Tentar de novo' }));
    expect(screen.getByText('Tela ok')).toBeInTheDocument();
  });
});
