import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { camposPendentes, EMPRESA } from '../lib/empresa';
import { paginaDoEndereco } from '../lib/legal';
import { Legal } from './Legal';

describe('Páginas legais', () => {
  it('abre pelo endereço', () => {
    expect(paginaDoEndereco('#privacidade')).toBe('privacidade');
    expect(paginaDoEndereco('#faq')).toBe('faq');
    expect(paginaDoEndereco('#criar-conta')).toBeNull();
  });

  it('privacidade diz quem é controlador e operador e promete não usar dado de paciente em marketing', () => {
    const { container } = render(<Legal pagina="privacidade" aoVoltar={() => {}} />);
    expect(screen.getByRole('heading', { level: 1, name: 'Política de Privacidade' })).toBeInTheDocument();
    const texto = container.textContent ?? '';
    expect(texto).toMatch(/a clínica é a controladora e o DentFlow é o operador/);
    expect(texto).toMatch(/nunca usá-los para marketing, publicidade, analytics/);
    expect(texto).toMatch(/secretária vê agenda, cadastro e financeiro, mas não o prontuário clínico/);
    expect(screen.getByRole('heading', { name: /Por quanto tempo/ })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: /Seus direitos/ })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: /Com quem compartilhamos/ })).toBeInTheDocument();
  });

  it('cookies lista cada item com finalidade e se é essencial', () => {
    render(<Legal pagina="cookies" aoVoltar={() => {}} />);
    for (const nome of ['odonto.sessao', 'dentflow.consentimento', 'dentflow.menuRecolhido', 'odonto.visao']) {
      expect(screen.getByRole('cell', { name: nome })).toBeInTheDocument();
    }
    expect(screen.getByText(/não tem Google Analytics, Pixel da Meta/)).toBeInTheDocument();
  });

  it('FAQ separa Pix e cartão e explica renovação, cancelamento e reembolso', () => {
    render(<Legal pagina="faq" aoVoltar={() => {}} />);
    expect(screen.getByText(/Quais formas de pagamento/)).toBeInTheDocument();
    expect(screen.getByText(/Pix:/)).toBeInTheDocument();
    expect(screen.getByText(/renova automaticamente todo mês/)).toBeInTheDocument();
    expect(screen.getByText('Como cancelo?')).toBeInTheDocument();
    expect(screen.getByText('Como peço o reembolso?')).toBeInTheDocument();
  });

  it('rodapé mostra os dados da empresa (ou o que falta preencher), sem inventar nada', () => {
    render(<Legal pagina="termos" aoVoltar={() => {}} />);
    const rodape = screen.getByRole('contentinfo');
    expect(rodape).toHaveTextContent(EMPRESA.razaoSocial);
    expect(rodape).toHaveTextContent(EMPRESA.documento);
    // Enquanto o Rodrigo não preencher, o texto deixa claro que falta (nunca um CNPJ inventado)
    for (const c of camposPendentes()) expect(EMPRESA[c]).toMatch(/^\[PREENCHER/);
  });
});
