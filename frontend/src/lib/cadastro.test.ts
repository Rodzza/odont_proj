import { describe, expect, it } from 'vitest';
import { cnpjValido, cpfValido, mascaraCep, mascaraDocumento, mascaraTelefone, problemaCro, problemaSenha, problemaWhatsapp } from './cadastro';

describe('regras do cadastro', () => {
  it('CPF e CNPJ pelos dígitos verificadores', () => {
    expect(cpfValido('529.982.247-25')).toBe(true);
    expect(cpfValido('529.982.247-24')).toBe(false);
    expect(cpfValido('111.111.111-11')).toBe(false);
    expect(cnpjValido('11.222.333/0001-81')).toBe(true);
    expect(cnpjValido('11.222.333/0001-82')).toBe(false);
    expect(cnpjValido('00000000000000')).toBe(false);
  });

  it('WhatsApp com DDD existente', () => {
    expect(problemaWhatsapp('(91) 98888-7777')).toBeNull();
    expect(problemaWhatsapp('(91) 3222-3333')).toBeNull();
    expect(problemaWhatsapp('(91) 88888-7777')).toMatch(/começa com 9/);
    expect(problemaWhatsapp('(20) 98888-7777')).toMatch(/DDD/);
  });

  it('CRO com UF e número', () => {
    expect(problemaCro('PA', '1234')).toBeNull();
    expect(problemaCro('', '1234')).toMatch(/estado/);
    expect(problemaCro('PA', '12a')).toMatch(/números/);
    expect(problemaSenha('SenhaForte123')).toBeNull();
    expect(problemaSenha('curta1')).toMatch(/10/);
  });

  it('máscaras', () => {
    expect(mascaraDocumento('52998224725', 'fisica')).toBe('529.982.247-25');
    expect(mascaraDocumento('11222333000181', 'juridica')).toBe('11.222.333/0001-81');
    expect(mascaraTelefone('91988887777')).toBe('(91) 98888-7777');
    expect(mascaraTelefone('9132223333')).toBe('(91) 3222-3333');
    expect(mascaraCep('66010000')).toBe('66010-000');
  });
});
