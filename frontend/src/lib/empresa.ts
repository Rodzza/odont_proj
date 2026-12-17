/**
 * Dados de quem vende o DentFlow: aparecem no rodapé, na Política de Privacidade, nos Termos e no FAQ.
 *
 * TUDO que começa com "[PREENCHER" depende do Rodrigo. Não invente: troque pelo dado real antes de
 * divulgar o link. O teste `empresa.test.ts` lista o que ainda falta.
 *
 * Ainda como pessoa física? A lei do comércio eletrônico (Decreto 7.962/2013, art. 2º) pede nome
 * e CPF ou CNPJ, endereço físico e eletrônico de quem vende. Ver o relatório da auditoria.
 */
export const EMPRESA = {
  marca: 'DentFlow',
  razaoSocial: '[PREENCHER: razão social (ou nome completo, se ainda for pessoa física)]',
  documento: '[PREENCHER: CNPJ 00.000.000/0000-00]',
  endereco: '[PREENCHER: endereço completo com CEP]',
  email: '[PREENCHER: e-mail de contato e suporte]',
  whatsapp: '[PREENCHER: WhatsApp do suporte, ou apagar esta linha]',
  encarregado: '[PREENCHER: nome do encarregado de dados (DPO)]',
  emailPrivacidade: '[PREENCHER: e-mail do encarregado, ex.: privacidade@seudominio]',
  foro: '[PREENCHER: cidade e UF do foro]',
  prazoRespostaReembolso: '[PREENCHER: prazo para responder pedido de reembolso, ex.: 5 dias úteis]',
  regraReembolsoAposArrependimento: '[PREENCHER: o que acontece com pedidos depois de 7 dias (ex.: sem reembolso do mês em curso, só cobrança indevida)]',
  diasGuardaAposCancelar: '[PREENCHER: por quantos dias os dados ficam disponíveis para exportar depois do fim da assinatura]',
} as const;

export type CampoEmpresa = keyof typeof EMPRESA;

export const falta = (v: string) => v.startsWith('[PREENCHER');

/** Campos que ainda dependem do Rodrigo. */
export const camposPendentes = (): CampoEmpresa[] =>
  (Object.keys(EMPRESA) as CampoEmpresa[]).filter((k) => falta(EMPRESA[k]));

/** Data da versão dos textos legais (igual a VERSAO_* em backend/app/lgpd.py). */
export const VERSAO_LEGAL = '14/12/2026';
