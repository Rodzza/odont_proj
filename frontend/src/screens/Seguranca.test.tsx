import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { lerSessao, salvarSessao } from '../lib/api';
import { Seguranca } from './Seguranca';

const resposta = (status: number, corpo: unknown) => Promise.resolve(new Response(JSON.stringify(corpo), { status, headers: { 'Content-Type': 'application/json' } }));

describe('Segurança da conta (2FA)', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    salvarSessao(null);
  });

  it('liga: senha, QR Code, código e mostra os códigos de recuperação', async () => {
    salvarSessao({ token: 'velho', nome: 'Dra. Ana', clinica: 'Sorriso' });
    let ativo = false;
    vi.spyOn(globalThis, 'fetch').mockImplementation((url) => {
      const u = String(url);
      if (u.endsWith('/auth/2fa')) return resposta(200, { ativo, codigos_restantes: ativo ? 8 : 0 });
      if (u.endsWith('/configurar')) return resposta(200, { segredo: 'ABCDEF', uri: 'otpauth://totp/x', qr: 'data:image/svg+xml;base64,AA==' });
      ativo = true;
      return resposta(200, { codigos: ['aaaaa-bbbbb', 'ccccc-ddddd'], sessao: { token: 'novo', nome: 'Dra. Ana', clinica: 'Sorriso' } });
    });
    const user = userEvent.setup();
    render(<Seguranca />);
    await user.click(await screen.findByRole('button', { name: 'Ligar a verificação em duas etapas' }));
    await user.type(screen.getByLabelText('Sua senha'), 'SenhaForte123');
    await user.click(screen.getByRole('button', { name: 'Continuar' }));
    expect(await screen.findByRole('img', { name: /Código QR/ })).toHaveAttribute('src', 'data:image/svg+xml;base64,AA==');
    expect(screen.getByText('ABCDEF')).toBeInTheDocument();
    await user.type(screen.getByLabelText('Código do aplicativo'), '123456');
    await user.click(screen.getByRole('button', { name: 'Ligar' }));
    expect(await screen.findByText('aaaaa-bbbbb')).toBeInTheDocument();
    expect(lerSessao()?.token).toBe('novo');
    await user.click(screen.getByRole('button', { name: 'Já guardei' }));
    expect(await screen.findByText(/Ligada\. Códigos de recuperação sobrando: 8/)).toBeInTheDocument();
  });

  it('mostra o erro do servidor (senha errada)', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation((url) =>
      String(url).endsWith('/auth/2fa') ? resposta(200, { ativo: false, codigos_restantes: 0 }) : resposta(400, { detail: 'Senha incorreta.' }),
    );
    const user = userEvent.setup();
    render(<Seguranca />);
    await user.click(await screen.findByRole('button', { name: 'Ligar a verificação em duas etapas' }));
    await user.type(screen.getByLabelText('Sua senha'), 'x');
    await user.click(screen.getByRole('button', { name: 'Continuar' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Senha incorreta.');
  });
});
