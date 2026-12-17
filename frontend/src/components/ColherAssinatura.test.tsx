import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ColherAssinatura } from './ColherAssinatura';

// jsdom não desenha em canvas: um contexto falso basta para o componente registrar o traço.
const ctx = { setTransform: vi.fn(), beginPath: vi.fn(), arc: vi.fn(), fill: vi.fn(), moveTo: vi.fn(), lineTo: vi.fn(), stroke: vi.fn() };

beforeEach(() => {
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(ctx as unknown as CanvasRenderingContext2D);
  vi.spyOn(HTMLCanvasElement.prototype, 'toDataURL').mockReturnValue('data:image/png;base64,AAAA');
  vi.spyOn(HTMLCanvasElement.prototype, 'getBoundingClientRect').mockReturnValue({ left: 0, top: 0, width: 600, height: 200 } as DOMRect);
});
afterEach(() => vi.restoreAllMocks());

const desenhar = (canvas: HTMLElement) => {
  fireEvent.pointerDown(canvas, { clientX: 10, clientY: 100, pointerId: 1 });
  fireEvent.pointerMove(canvas, { clientX: 80, clientY: 120, pointerId: 1 });
  fireEvent.pointerMove(canvas, { clientX: 160, clientY: 90, pointerId: 1 });
  fireEvent.pointerUp(canvas, { clientX: 160, clientY: 90, pointerId: 1 });
};

describe('ColherAssinatura', () => {
  it('só libera depois de confirmar a declaração e assinar, e envia para a rota do documento', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ id: 7 }), { status: 201 }));
    vi.stubGlobal('fetch', fetchMock);
    const assinado = vi.fn();
    render(
      <ColherAssinatura documento="termo" caminho="/termos/3/assinatura" titulo="Assinar TCLE" paciente={{ nome: 'Maria', responsavel: 'João' }} onAssinado={assinado} onFechar={() => {}}>
        <p>Texto do termo</p>
      </ColherAssinatura>,
    );
    const user = userEvent.setup();
    const botao = screen.getByRole('button', { name: 'Confirmar assinatura' });
    expect(botao).toBeDisabled();

    desenhar(screen.getByRole('img', { name: /Assinatura de Maria/ }));
    expect(botao).toBeDisabled(); // falta confirmar a declaração
    await user.click(screen.getByRole('checkbox'));
    expect(botao).toBeEnabled();

    // Trocar para o responsável preenche o nome dele
    await user.click(screen.getByRole('button', { name: 'Responsável legal' }));
    expect(screen.getByLabelText('Nome do responsável')).toHaveValue('João');

    await user.click(botao);
    const [url, init] = fetchMock.mock.calls[0];
    expect(String(url)).toMatch(/\/termos\/3\/assinatura$/);
    expect(JSON.parse(init.body)).toEqual({ imagem: 'data:image/png;base64,AAAA', assinante: 'responsavel', nome_assinante: 'João', confirmo: true });
    expect(assinado).toHaveBeenCalledWith({ id: 7 });
    vi.unstubAllGlobals();
  });

  it('um toque sem querer não conta como assinatura', async () => {
    render(
      <ColherAssinatura documento="evolucao" caminho="/evolucoes/1/assinatura" titulo="Assinar" paciente={{ nome: 'Maria', responsavel: null }} onAssinado={() => {}} onFechar={() => {}}>
        <p>Anotação</p>
      </ColherAssinatura>,
    );
    const canvas = screen.getByRole('img', { name: /Assinatura de Maria/ });
    fireEvent.pointerDown(canvas, { clientX: 10, clientY: 10, pointerId: 1 });
    fireEvent.pointerUp(canvas, { clientX: 11, clientY: 10, pointerId: 1 });
    await userEvent.setup().click(screen.getByRole('checkbox'));
    expect(screen.getByRole('button', { name: 'Confirmar assinatura' })).toBeDisabled();
  });
});
