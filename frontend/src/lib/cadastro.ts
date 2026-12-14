/** Regras da tela "Criar conta". O servidor confere tudo de novo; aqui é só para avisar antes. */

export const UFS = [
  'AC', 'AL', 'AM', 'AP', 'BA', 'CE', 'DF', 'ES', 'GO', 'MA', 'MG', 'MS', 'MT', 'PA', 'PB', 'PE', 'PI',
  'PR', 'RJ', 'RN', 'RO', 'RR', 'RS', 'SC', 'SE', 'SP', 'TO',
] as const;

const DDDS = new Set([
  11, 12, 13, 14, 15, 16, 17, 18, 19, 21, 22, 24, 27, 28, 31, 32, 33, 34, 35, 37, 38, 41, 42, 43, 44, 45, 46,
  47, 48, 49, 51, 53, 54, 55, 61, 62, 63, 64, 65, 66, 67, 68, 69, 71, 73, 74, 75, 77, 79, 81, 82, 83, 84, 85,
  86, 87, 88, 89, 91, 92, 93, 94, 95, 96, 97, 98, 99,
]);

export const digitos = (v: string): string => v.replace(/\D/g, '');

export function cpfValido(v: string): boolean {
  const c = digitos(v);
  if (c.length !== 11 || /^(\d)\1+$/.test(c)) return false;
  for (const n of [9, 10]) {
    let soma = 0;
    for (let i = 0; i < n; i++) soma += Number(c[i]) * (n + 1 - i);
    if (((soma * 10) % 11) % 10 !== Number(c[n])) return false;
  }
  return true;
}

export function cnpjValido(v: string): boolean {
  const c = digitos(v);
  if (c.length !== 14 || /^(\d)\1+$/.test(c)) return false;
  for (const tam of [12, 13]) {
    const pesos = tam === 12 ? [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2] : [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
    const soma = pesos.reduce((s, p, i) => s + p * Number(c[i]), 0);
    const dig = soma % 11 < 2 ? 0 : 11 - (soma % 11);
    if (dig !== Number(c[tam])) return false;
  }
  return true;
}

export function problemaWhatsapp(v: string): string | null {
  const t = digitos(v);
  if (!t) return 'Informe o WhatsApp da clínica.';
  if ((t.length !== 10 && t.length !== 11) || !DDDS.has(Number(t.slice(0, 2)))) return 'Use DDD + número, ex.: (91) 98888-7777.';
  if (t.length === 11 && t[2] !== '9') return 'Celular com 11 dígitos começa com 9 depois do DDD.';
  return null;
}

export function problemaCro(uf: string, numero: string): string | null {
  if (!UFS.includes(uf as (typeof UFS)[number])) return 'Escolha o estado do CRO.';
  if (!/^\d{1,7}$/.test(numero) || Number(numero) === 0) return 'O número do CRO tem só números (até 7).';
  return null;
}

export function problemaSenha(s: string): string | null {
  if (s.length < 10) return 'A senha precisa de pelo menos 10 caracteres.';
  if (!/[A-Za-zÀ-ÿ]/.test(s) || !/\d/.test(s)) return 'A senha precisa ter letras e números.';
  return null;
}

/** Máscaras aplicadas enquanto digita. */
export function mascaraDocumento(v: string, tipo: 'fisica' | 'juridica'): string {
  const d = digitos(v).slice(0, tipo === 'fisica' ? 11 : 14);
  if (tipo === 'fisica') return d.replace(/(\d{3})(\d)/, '$1.$2').replace(/(\d{3})(\d)/, '$1.$2').replace(/(\d{3})(\d{1,2})$/, '$1-$2');
  return d.replace(/^(\d{2})(\d)/, '$1.$2').replace(/^(\d{2})\.(\d{3})(\d)/, '$1.$2.$3').replace(/\.(\d{3})(\d)/, '.$1/$2').replace(/(\d{4})(\d{1,2})$/, '$1-$2');
}

export function mascaraTelefone(v: string): string {
  const d = digitos(v).slice(0, 11);
  if (d.length <= 2) return d.length ? `(${d}` : '';
  const resto = d.slice(2);
  const corte = d.length === 11 ? 5 : 4;
  return `(${d.slice(0, 2)}) ${resto.length > corte ? `${resto.slice(0, corte)}-${resto.slice(corte)}` : resto}`;
}

export const mascaraCep = (v: string): string => {
  const d = digitos(v).slice(0, 8);
  return d.length > 5 ? `${d.slice(0, 5)}-${d.slice(5)}` : d;
};

export const LOGO_MAX = 2 * 1024 * 1024;
export const TIPOS_LOGO = ['image/png', 'image/jpeg', 'image/webp'];

export function problemaLogo(f: File | null): string | null {
  if (!f) return null;
  if (!TIPOS_LOGO.includes(f.type)) return 'A logo precisa ser uma imagem JPG, PNG ou WEBP.';
  if (f.size > LOGO_MAX) return 'Logo maior que 2 MB. Diminua a imagem e tente de novo.';
  return null;
}
