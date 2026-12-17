import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CriarConta } from './CriarConta';

const resposta = (status: number, corpo: unknown) =>
  Promise.resolve(new Response(JSON.stringify(corpo), { status, headers: { 'Content-Type': 'application/json' } }));

const RECEITA = {
  razao_social: 'SORRISO ODONTOLOGIA LTDA', nome_fantasia: 'Sorriso', situacao: 'Ativa', cep: '66010000',
  logradouro: 'Rua das Flores', numero: '100', complemento: '', bairro: 'Campina', cidade: 'Belém', uf: 'PA',
};

function servidor(cadastro = resposta(201, { token: 't', nome: 'Dra. Ana', clinica: 'Sorriso' })) {
  return vi.spyOn(globalThis, 'fetch').mockImplementation((url) => {
    const u = String(url);
    if (u.includes('/cadastro/cnpj/')) return resposta(200, RECEITA);
    if (u.includes('/cadastro/cep/')) return resposta(200, { cep: '66010000', logradouro: 'Rua das Flores', bairro: 'Campina', cidade: 'Belém', uf: 'PA' });
    if (u.includes('/clinica/logo')) return Promise.resolve(new Response(null, { status: 204 }));
    return cadastro;
  });
}

describe('Criar conta', () => {
  beforeEach(() => {
    URL.createObjectURL = vi.fn(() => 'blob:logo');
    URL.revokeObjectURL = vi.fn();
  });
  afterEach(() => vi.restoreAllMocks());

  it('confere o CNPJ na Receita e preenche nome e endereço', async () => {
    servidor();
    const user = userEvent.setup();
    render(<CriarConta aoCriar={() => {}} aoVoltar={() => {}} />);
    await user.type(screen.getByLabelText('CNPJ'), '11222333000181');
    expect(screen.getByLabelText('CNPJ')).toHaveValue('11.222.333/0001-81');
    expect(await screen.findByText(/SORRISO ODONTOLOGIA LTDA/)).toBeInTheDocument();
    expect(screen.getByLabelText('Nome da clínica')).toHaveValue('Sorriso');
    expect(screen.getByLabelText('Rua / avenida')).toHaveValue('Rua das Flores');
    expect(screen.getByLabelText('CEP')).toHaveValue('66010-000');
  });

  it('avisa CNPJ com dígito errado sem chamar a Receita', async () => {
    const f = servidor();
    const user = userEvent.setup();
    render(<CriarConta aoCriar={() => {}} aoVoltar={() => {}} />);
    await user.type(screen.getByLabelText('CNPJ'), '11222333000182');
    expect(await screen.findByText('CNPJ inválido: confira os números.')).toBeInTheDocument();
    expect(f).not.toHaveBeenCalled();
  });

  it('não envia com campos faltando e mostra o que corrigir', async () => {
    const f = servidor();
    const user = userEvent.setup();
    render(<CriarConta aoCriar={() => {}} aoVoltar={() => {}} />);
    await user.click(screen.getByRole('button', { name: 'Criar conta e continuar' }));
    expect(screen.getByRole('alert')).toHaveTextContent('Confira os campos marcados.');
    expect(screen.getByText('Informe o nome da clínica.')).toBeInTheDocument();
    expect(screen.getByText('Aceite os termos para continuar.')).toBeInTheDocument();
    expect(f).not.toHaveBeenCalled();
  });

  it('pessoa física com CPF: cria a conta, envia a logo e segue para o onboarding', async () => {
    const f = servidor();
    const aoCriar = vi.fn();
    const user = userEvent.setup();
    render(<CriarConta aoCriar={aoCriar} aoVoltar={() => {}} />);
    await user.type(screen.getByLabelText('Nome da clínica'), 'Consultório Dra. Ana');
    await user.upload(screen.getByLabelText('Logo da clínica'), new File(['png'], 'logo.png', { type: 'image/png' }));
    await user.click(screen.getByRole('radio', { name: 'Pessoa física (CPF)' }));
    await user.type(screen.getByLabelText('CPF'), '52998224725');
    expect(await screen.findByText(/CPF válido/)).toBeInTheDocument();
    await user.type(screen.getByLabelText('CEP'), '66010000');
    await vi.waitFor(() => expect(screen.getByLabelText('Bairro')).toHaveValue('Campina'));
    await user.type(screen.getByLabelText('Número'), '100');
    await user.type(screen.getByLabelText('Nome completo'), 'Dra. Ana Lima');
    await user.selectOptions(screen.getByLabelText('Estado do CRO'), 'PA');
    await user.type(screen.getByLabelText('Número do CRO'), '1234');
    await user.type(screen.getByLabelText('E-mail'), 'ana@sorriso.com');
    await user.type(screen.getByLabelText('WhatsApp da clínica'), '91988887777');
    await user.type(screen.getByLabelText('Crie uma senha'), 'SenhaForte123');
    await user.click(screen.getByRole('checkbox'));
    await user.click(screen.getByRole('button', { name: 'Criar conta e continuar' }));
    await vi.waitFor(() => expect(aoCriar).toHaveBeenCalledWith({ token: 't', nome: 'Dra. Ana', clinica: 'Sorriso' }, false));
    const envio = f.mock.calls.find(([u, o]) => String(u).endsWith('/cadastro') && o?.method === 'POST');
    const corpo = JSON.parse(String(envio?.[1]?.body));
    expect(corpo).toMatchObject({ tipo_pessoa: 'fisica', documento: '52998224725', cep: '66010000', whatsapp: '91988887777', cro_uf: 'PA', cro_numero: '1234', uf: 'PA', cidade: 'Belém' });
    expect(f.mock.calls.some(([u]) => String(u).endsWith('/clinica/logo'))).toBe(true);
  });

  it('mostra o erro do servidor (e-mail já usado)', async () => {
    servidor(resposta(409, { detail: 'Já existe uma conta com este e-mail. Entre com ele ou use outro.' }));
    const user = userEvent.setup();
    render(<CriarConta aoCriar={() => {}} aoVoltar={() => {}} />);
    await user.type(screen.getByLabelText('Nome da clínica'), 'X');
    await user.click(screen.getByRole('radio', { name: 'Pessoa física (CPF)' }));
    await user.type(screen.getByLabelText('CPF'), '52998224725');
    await user.type(screen.getByLabelText('CEP'), '66010000');
    await vi.waitFor(() => expect(screen.getByLabelText('Bairro')).toHaveValue('Campina'));
    await user.type(screen.getByLabelText('Nome da clínica'), 'yz');
    await user.type(screen.getByLabelText('Número'), '1');
    await user.type(screen.getByLabelText('Nome completo'), 'Dra. Ana');
    await user.selectOptions(screen.getByLabelText('Estado do CRO'), 'PA');
    await user.type(screen.getByLabelText('Número do CRO'), '1');
    await user.type(screen.getByLabelText('E-mail'), 'a@b.com');
    await user.type(screen.getByLabelText('WhatsApp da clínica'), '91988887777');
    await user.type(screen.getByLabelText('Crie uma senha'), 'SenhaForte123');
    await user.click(screen.getByRole('checkbox'));
    await user.click(screen.getByRole('button', { name: 'Criar conta e continuar' }));
    expect(await screen.findByText(/Já existe uma conta com este e-mail/)).toBeInTheDocument();
  });

  it('aceite começa desmarcado e tem link para os termos e a privacidade', () => {
    render(<CriarConta aoCriar={() => {}} aoVoltar={() => {}} />);
    expect(screen.getByRole('checkbox', { name: /Termos de Uso/ })).not.toBeChecked();
    expect(screen.getByRole('link', { name: 'Termos de Uso' })).toHaveAttribute('href', '/#termos');
    expect(screen.getByRole('link', { name: 'Política de Privacidade' })).toHaveAttribute('href', '/#privacidade');
  });
});
