import { describe, expect, it } from 'vitest';
import {
  DETALHE, VAZIO, alternarEvitar, anterior, fraseEvitar, frasesResumo, planoPersonalizado, porQue, progresso, proxima,
  responder, type Contexto, type Respostas,
} from './onboarding';

const ctx: Contexto = { pagante: false, emTeste: false, feitos: [] };
const tudo: Respostas = {
  papel: 'dono', objetivo: 'faltas', detalhe: 'sem_avisar', evitar: ['agenda_vazia', 'inadimplencia'],
  cadeiras: '2_3', atendimentos: '50_100', como_agenda: 'whatsapp_papel',
};

describe('ramificação do onboarding', () => {
  it('segue a ordem das perguntas até o plano e o teste', () => {
    const ordem = ['acolhimento'];
    let e = proxima('acolhimento', ctx);
    while (e !== 'fim') {
      ordem.push(e);
      e = proxima(e, ctx);
    }
    expect(ordem).toEqual([
      'acolhimento', 'papel', 'objetivo', 'detalhe', 'evitar', 'cadeiras', 'atendimentos', 'como_agenda',
      'resumo', 'plano', 'teste', 'agenda', 'equipe', 'lembretes',
    ]);
  });

  it('quem já paga ou já está no teste não vê o paywall de novo', () => {
    expect(proxima('plano', { ...ctx, pagante: true })).toBe('agenda');
    expect(proxima('plano', { ...ctx, emTeste: true, feitos: ['agenda', 'equipe', 'lembretes'] })).toBe('fim');
    expect(proxima('plano', { ...ctx, emTeste: true, feitos: ['agenda'] })).toBe('equipe');
  });

  it('configuração pula o que já foi feito e a confirmação leva à primeira vitória', () => {
    expect(proxima('agenda', { ...ctx, feitos: ['agenda', 'equipe'] })).toBe('lembretes');
    expect(proxima('lembretes', { ...ctx, vitoria: true })).toBe('vitoria');
    expect(proxima('lembretes', ctx)).toBe('fim');
  });

  it('voltar funciona até o acolhimento, mas não sai da configuração para as perguntas', () => {
    expect(anterior('detalhe')).toBe('objetivo');
    expect(anterior('teste')).toBe('plano');
    expect(anterior('acolhimento')).toBeNull();
    expect(anterior('agenda')).toBeNull();
    expect(anterior('lembretes')).toBe('equipe');
  });

  it('trocar o objetivo apaga a resposta da tela 4 do objetivo antigo', () => {
    const r = responder(tudo, 'objetivo', 'financeiro');
    expect(r.detalhe).toBeNull();
    expect(responder(tudo, 'objetivo', 'faltas').detalhe).toBe('sem_avisar');
  });

  it('tela 4 tem uma pergunta para cada objetivo', () => {
    expect(DETALHE.faltas.pergunta).toBe('O que mais acontece hoje?');
    expect(DETALHE.whatsapp.opcoes).toHaveLength(4);
    expect(DETALHE.retorno.opcoes).toHaveLength(3);
  });

  it('evitar aceita até 2 e desmarca ao tocar de novo', () => {
    expect(alternarEvitar(['retrabalho', 'inadimplencia'], 'agenda_vazia')).toEqual(['retrabalho', 'inadimplencia']);
    expect(alternarEvitar(['retrabalho'], 'retrabalho')).toEqual([]);
  });

  it('a barra de progresso enche ao longo das perguntas', () => {
    expect(progresso('acolhimento')).toBe(0);
    expect(progresso('papel')).toBeLessThan(progresso('como_agenda'));
    expect(progresso('plano')).toBe(100);
  });
});

describe('textos personalizados', () => {
  it('resumo usa papel, objetivo e meio', () => {
    expect(frasesResumo(tudo)).toBe('Entendi: você é dono ou sócio, quer diminuir faltas e cancelamentos e hoje agenda por WhatsApp ou papel.');
  });

  it('o plano tem 3 passos e a resposta da tela 4 escolhe o primeiro', () => {
    expect(planoPersonalizado(tudo)).toHaveLength(3);
    expect(planoPersonalizado({ ...tudo, detalhe: 'nao_remarca' })[0].id).toBe('remarcar');
    expect(planoPersonalizado({ ...tudo, objetivo: 'financeiro', detalhe: 'inadimplencia' })[0].id).toBe('cobrar');
    expect(planoPersonalizado({ ...tudo, detalhe: 'confirma_nao_vem' }).map((p) => p.titulo)).toContain('Ver quem confirma e não aparece');
    expect(planoPersonalizado(VAZIO)).toEqual([]);
  });

  it('o plano não promete o que o DentFlow ainda não faz', () => {
    const textos = (['agenda', 'faltas', 'retorno', 'financeiro', 'whatsapp'] as const)
      .flatMap((o) => planoPersonalizado({ ...tudo, objetivo: o, detalhe: null }))
      .map((p) => `${p.titulo} ${p.texto}`.toLowerCase())
      .join(' ');
    for (const proibido of ['lista de espera', 'automátic', 'repasse', 'comiss']) expect(textos).not.toContain(proibido);
  });

  it('frases de impacto usam as respostas', () => {
    expect(porQue({ ...tudo, objetivo: 'whatsapp', detalhe: 'mais_3h' })).toMatch(/^Mais de 3 horas por dia/);
    expect(porQue(tudo)).toContain('50 a 100 atendimentos');
    expect(fraseEvitar(tudo)).toBe('E longe do que você quer evitar: agenda vazia na semana e inadimplência.');
  });
});
