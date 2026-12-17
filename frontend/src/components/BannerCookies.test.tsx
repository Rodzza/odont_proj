import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { act } from 'react';
import { describe, expect, it } from 'vitest';
import { abrirPreferenciasCookies, lerEscolha } from '../lib/consentimento';
import { BannerCookies } from './BannerCookies';

describe('Aviso de cookies', () => {
  it('aparece na primeira visita com recusar e aceitar do mesmo tamanho', () => {
    render(<BannerCookies />);
    const recusar = screen.getByRole('button', { name: 'Recusar opcionais' });
    const aceitar = screen.getByRole('button', { name: 'Aceitar todos' });
    expect(recusar.className).toBe(aceitar.className);
    expect(screen.getByRole('link', { name: 'Política de Cookies' })).toHaveAttribute('href', '/#cookies');
  });

  it('recusar fecha e grava a recusa', async () => {
    render(<BannerCookies />);
    await userEvent.setup().click(screen.getByRole('button', { name: 'Recusar opcionais' }));
    expect(screen.queryByRole('region', { name: 'Aviso de cookies' })).toBeNull();
    expect(lerEscolha()).toMatchObject({ preferencias: false, estatisticas: false });
  });

  it('aceitar fecha e grava o aceite', async () => {
    render(<BannerCookies />);
    await userEvent.setup().click(screen.getByRole('button', { name: 'Aceitar todos' }));
    expect(lerEscolha()).toMatchObject({ preferencias: true });
  });

  it('personalizar começa com preferências desmarcadas e reabre pelo rodapé', async () => {
    const user = userEvent.setup();
    render(<BannerCookies />);
    await user.click(screen.getByRole('button', { name: 'Personalizar' }));
    const prefs = screen.getByRole('checkbox', { name: /Preferências/ });
    expect(prefs).not.toBeChecked();
    await user.click(prefs);
    await user.click(screen.getByRole('button', { name: 'Salvar minha escolha' }));
    expect(lerEscolha()).toMatchObject({ preferencias: true, estatisticas: false });
    expect(screen.queryByRole('region', { name: 'Aviso de cookies' })).toBeNull();

    act(() => abrirPreferenciasCookies());
    expect(screen.getByRole('checkbox', { name: /Preferências/ })).toBeChecked();
  });

  it('não volta a aparecer depois da escolha', async () => {
    const { unmount } = render(<BannerCookies />);
    await userEvent.setup().click(screen.getByRole('button', { name: 'Recusar opcionais' }));
    unmount();
    render(<BannerCookies />);
    expect(screen.queryByRole('region', { name: 'Aviso de cookies' })).toBeNull();
  });
});
