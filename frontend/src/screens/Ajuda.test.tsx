import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type { MeuPlano } from '../lib/plano';
import { Ajuda } from './Ajuda';

const fundador: MeuPlano = {
  plano: 'fundador', nome: 'Fundador', situacao: 'ativa', recursos: ['painel_financeiro', 'materiais', 'lembrete_whatsapp', 'precisa_atencao', 'ortodontia', 'implantodontia', 'ia'],
  fim_periodo: null, pode_gerenciar: false, pagamento_configurado: true, planos: [],
};

describe('Ajuda', () => {
  it('mostra o guia de cada aba e reabre o tour', async () => {
    const rever = vi.fn();
    render(<Ajuda plano={fundador} aoRever={rever} aoVerPlanos={() => {}} />);
    expect(screen.getByText('Prontuário (dentro do paciente)')).toBeInTheDocument();
    expect(screen.queryByText('Disponível em outros planos')).not.toBeInTheDocument();
    await userEvent.setup().click(screen.getByRole('button', { name: 'Rever o tour' }));
    expect(rever).toHaveBeenCalled();
  });

  it('no Essencial mostra o que os outros planos liberam', async () => {
    const ver = vi.fn();
    render(<Ajuda plano={{ ...fundador, plano: 'essencial', recursos: [] }} aoRever={() => {}} aoVerPlanos={ver} />);
    expect(screen.getByText('Disponível em outros planos')).toBeInTheDocument();
    await userEvent.setup().click(screen.getAllByRole('button', { name: 'Liberar no plano Profissional' })[0]);
    expect(ver).toHaveBeenCalled();
  });
});
