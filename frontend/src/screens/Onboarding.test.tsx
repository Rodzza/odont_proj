import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { VAZIO, type Perfil } from '../lib/onboarding';
import { Onboarding } from './Onboarding';

const json = (corpo: unknown, status = 200) =>
  Promise.resolve(new Response(JSON.stringify(corpo), { status, headers: { 'Content-Type': 'application/json' } }));

const novo = (): Perfil => ({
  respostas: { ...VAZIO }, etapa: 'acolhimento', equipe: [], config_feita: [], mostrar: true, concluido: false,
  teste_iniciado_em: null, teste_ate: null, primeira_vitoria_em: null,
});

/** Servidor de mentira: guarda o perfil como o backend faria. */
let servidor: Perfil;
let puts: unknown[];
beforeEach(() => {
  servidor = novo();
  puts = [];
  vi.spyOn(globalThis, 'fetch').mockImplementation((url, init) => {
    const u = String(url);
    if (u.endsWith('/onboarding') && init?.method === 'PUT') {
      const corpo = JSON.parse(String(init.body));
      puts.push(corpo);
      servidor = { ...servidor, ...corpo };
      servidor.mostrar = servidor.etapa !== 'fim';
      servidor.concluido = servidor.concluido || servidor.etapa === 'plano';
      return json(servidor);
    }
    if (u.endsWith('/onboarding/teste')) {
      servidor = { ...servidor, etapa: 'agenda', teste_iniciado_em: '2026-12-10T12:00:00Z', teste_ate: '2026-12-24T12:00:00Z' };
      return json(servidor);
    }
    return json([]);
  });
});
afterEach(() => vi.restoreAllMocks());

const props = { clinica: 'Consultório Sorriso', pagante: false, aoTerminar: () => {}, aoSair: () => {} };

describe('Onboarding', () => {
  it('uma pergunta por tela, salva cada resposta e ramifica pelo objetivo', async () => {
    const user = userEvent.setup();
    render(<Onboarding perfil={novo()} {...props} />);
    expect(screen.getByRole('heading', { name: /Vamos montar a sua clínica/ })).toBeInTheDocument();
    expect(screen.getByText('Primeiro, vamos entender a sua rotina. Sem telas de funcionalidades.')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Começar' }));

    await user.click(await screen.findByRole('radio', { name: 'Dono ou sócio' }));
    expect(await screen.findByRole('heading', { name: 'O que você mais quer resolver na sua clínica?' })).toBeInTheDocument();
    expect(screen.getByRole('progressbar', { name: 'Progresso' })).toBeInTheDocument();
    await user.click(screen.getByRole('radio', { name: 'Diminuir faltas e cancelamentos' }));
    expect(await screen.findByRole('heading', { name: 'O que mais acontece hoje?' })).toBeInTheDocument();
    expect(puts[puts.length - 1]).toMatchObject({ etapa: 'detalhe', respostas: { papel: 'dono', objetivo: 'faltas' } });

    // Volta e muda o objetivo: a pergunta da tela 4 muda junto
    await user.click(screen.getByRole('button', { name: '‹ Voltar' }));
    const faltas = await screen.findByRole('radio', { name: 'Diminuir faltas e cancelamentos' });
    expect(faltas).toHaveAttribute('aria-checked', 'true');
    await user.click(screen.getByRole('radio', { name: 'Organizar o financeiro e os repasses' }));
    expect(await screen.findByRole('heading', { name: 'O que mais bagunça o financeiro hoje?' })).toBeInTheDocument();
  });

  it('do resumo ao plano personalizado e ao teste grátis', async () => {
    const user = userEvent.setup();
    const r = {
      papel: 'gerente' as const, objetivo: 'faltas' as const, detalhe: 'nao_remarca', evitar: ['agenda_vazia' as const],
      cadeiras: '2_3' as const, atendimentos: '50_100' as const, como_agenda: 'planilha' as const,
    };
    servidor = { ...novo(), respostas: r, etapa: 'resumo' };
    render(<Onboarding perfil={servidor} {...props} />);
    expect(screen.getByRole('heading', { name: 'Entendi: você é gerente ou recepcionista, quer diminuir faltas e cancelamentos e hoje agenda por planilha.' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Ver meu plano' }));
    expect(await screen.findByRole('heading', { name: 'Seu plano para diminuir faltas e cancelamentos' })).toBeInTheDocument();
    const passos = screen.getAllByRole('listitem');
    expect(passos).toHaveLength(3);
    expect(passos[0]).toHaveTextContent('Horário de quem cancelou ocupado de novo');
    await user.click(screen.getByRole('button', { name: 'Quero esse resultado' }));
    expect(await screen.findByRole('heading', { name: 'Comece seu teste grátis e veja a queda nas faltas acontecer na clínica.' })).toBeInTheDocument();
    expect(screen.getByText('Cancele quando quiser.')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Começar teste grátis' }));
    expect(await screen.findByRole('heading', { name: /Coloque na agenda a próxima consulta da planilha/ })).toBeInTheDocument();
    expect(screen.getByText('Passo 1 de 3')).toBeInTheDocument();
  });

  it('evitar aceita até 2 escolhas', async () => {
    const user = userEvent.setup();
    render(<Onboarding perfil={{ ...novo(), etapa: 'evitar', respostas: { ...VAZIO, papel: 'dono', objetivo: 'faltas', detalhe: 'sem_avisar' } }} {...props} />);
    expect(screen.getByRole('button', { name: 'Continuar' })).toBeDisabled();
    await user.click(screen.getByRole('button', { name: 'Retrabalho manual' }));
    await user.click(screen.getByRole('button', { name: 'Inadimplência' }));
    expect(screen.getByRole('button', { name: 'Agenda vazia na semana' })).toBeDisabled();
    await user.click(screen.getByRole('button', { name: 'Continuar' }));
    await waitFor(() => expect(puts[puts.length - 1]).toMatchObject({ etapa: 'cadeiras', respostas: { evitar: ['retrabalho', 'inadimplencia'] } }));
  });

  it('quem atende sozinho pode seguir sem equipe; fazer depois termina no início', async () => {
    const user = userEvent.setup();
    const fim = vi.fn();
    const r = { ...VAZIO, papel: 'dentista' as const, cadeiras: '1' as const };
    render(<Onboarding perfil={{ ...novo(), etapa: 'equipe', respostas: r }} {...props} aoTerminar={fim} />);
    expect(screen.getByRole('heading', { name: 'Alguém trabalha com você?' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Só eu, por enquanto' }));
    expect(await screen.findByRole('heading', { name: 'Sua primeira confirmação sai daqui' })).toBeInTheDocument();
    expect(puts[puts.length - 1]).toMatchObject({ config_feita: ['equipe'], equipe: [] });
    await user.click(screen.getByRole('button', { name: 'Ir para o meu início' }));
    await waitFor(() => expect(fim).toHaveBeenCalledOnce());
  });
});
