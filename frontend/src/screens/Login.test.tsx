import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Login } from './Login';

const resposta = (status: number, corpo: unknown) => Promise.resolve(new Response(JSON.stringify(corpo), { status, headers: { 'Content-Type': 'application/json' } }));

describe('Login (interface)', () => {
  afterEach(() => vi.restoreAllMocks());

  it('mostra a mensagem do servidor quando a senha está errada', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(() => resposta(401, { detail: 'E-mail ou senha incorretos.' }));
    const user = userEvent.setup();
    const onEntrar = vi.fn();
    render(<Login onEntrar={onEntrar} />);
    await user.type(screen.getByLabelText('E-mail'), 'ana@consultorio.com');
    await user.type(screen.getByLabelText('Senha'), 'errada');
    await user.click(screen.getByRole('button', { name: 'Entrar' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('E-mail ou senha incorretos.');
    expect(onEntrar).not.toHaveBeenCalled();
  });

  it('entra e devolve a sessão', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(() => resposta(200, { token: 't', nome: 'Dra. Ana', clinica: 'Sorriso' }));
    const user = userEvent.setup();
    const onEntrar = vi.fn();
    render(<Login onEntrar={onEntrar} />);
    await user.type(screen.getByLabelText('E-mail'), 'ana@consultorio.com');
    await user.type(screen.getByLabelText('Senha'), 'SenhaForte123');
    await user.click(screen.getByRole('button', { name: 'Entrar' }));
    await vi.waitFor(() => expect(onEntrar).toHaveBeenCalledWith({ token: 't', nome: 'Dra. Ana', clinica: 'Sorriso' }));
  });

  it('pede o código quando a verificação em duas etapas está ligada', async () => {
    const chamadas: string[] = [];
    vi.spyOn(globalThis, 'fetch').mockImplementation((url, init) => {
      const u = String(url);
      chamadas.push(u);
      if (u.endsWith('/health')) return resposta(200, { ok: true });
      if (u.endsWith('/auth/login')) return resposta(200, { precisa_2fa: true, desafio: 'desafio-123' });
      expect(JSON.parse(String(init?.body))).toEqual({ desafio: 'desafio-123', codigo: '123456' });
      return resposta(200, { token: 't2', nome: 'Dra. Ana', clinica: 'Sorriso' });
    });
    const user = userEvent.setup();
    const onEntrar = vi.fn();
    render(<Login onEntrar={onEntrar} />);
    await user.type(screen.getByLabelText('E-mail'), 'ana@consultorio.com');
    await user.type(screen.getByLabelText('Senha'), 'SenhaForte123');
    await user.click(screen.getByRole('button', { name: 'Entrar' }));
    expect(await screen.findByRole('heading', { name: 'Verificação em duas etapas' })).toBeInTheDocument();
    expect(onEntrar).not.toHaveBeenCalled();
    await user.type(screen.getByLabelText('Código'), '123456');
    await user.click(screen.getByRole('button', { name: 'Confirmar código' }));
    await vi.waitFor(() => expect(onEntrar).toHaveBeenCalledWith({ token: 't2', nome: 'Dra. Ana', clinica: 'Sorriso' }));
    expect(chamadas.some((c) => c.endsWith('/auth/2fa/entrar'))).toBe(true);
  });

  it('botão desabilitado sem e-mail e senha', () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(() => resposta(200, { ok: true }));
    render(<Login onEntrar={() => {}} />);
    expect(screen.getByRole('button', { name: 'Entrar' })).toBeDisabled();
  });

  it('mostra a animação enquanto o servidor acorda e some quando ele responde', async () => {
    let acordar: (r: Response) => void = () => {};
    vi.spyOn(globalThis, 'fetch').mockImplementation(() => new Promise<Response>((ok) => (acordar = ok)));
    render(<Login onEntrar={() => {}} />);
    expect(screen.getByRole('status')).toHaveTextContent('Preparando o DentFlow…');
    expect(screen.getByLabelText('E-mail').closest('form')).toHaveAttribute('inert');
    acordar(new Response('{"ok":true}', { status: 200 }));
    await vi.waitFor(() => expect(screen.getByLabelText('E-mail').closest('form')).not.toHaveAttribute('inert'));
    await vi.waitFor(() => expect(screen.queryByRole('status')).not.toBeInTheDocument());
  });

  it('mostra a animação enquanto o login é processado', async () => {
    let entrar: (r: Response) => void = () => {};
    vi.spyOn(globalThis, 'fetch').mockImplementation((url) =>
      String(url).endsWith('/health') ? resposta(200, { ok: true }) : new Promise<Response>((ok) => (entrar = ok)),
    );
    const user = userEvent.setup();
    const onEntrar = vi.fn();
    render(<Login onEntrar={onEntrar} />);
    await vi.waitFor(() => expect(screen.getByLabelText('E-mail').closest('form')).not.toHaveAttribute('inert'));
    await user.type(screen.getByLabelText('E-mail'), 'ana@consultorio.com');
    await user.type(screen.getByLabelText('Senha'), 'SenhaForte123');
    await user.click(screen.getByRole('button', { name: 'Entrar' }));
    expect(await screen.findByText('Entrando no consultório…')).toBeInTheDocument();
    entrar(new Response(JSON.stringify({ token: 't', nome: 'Dra. Ana', clinica: 'Sorriso' }), { status: 200 }));
    await vi.waitFor(() => expect(onEntrar).toHaveBeenCalled());
  });
});
