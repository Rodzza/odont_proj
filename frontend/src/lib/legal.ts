/** Páginas legais que abrem sem login em /#privacidade, /#termos, /#cookies e /#faq (screens/Legal.tsx). */
export type PaginaLegal = 'privacidade' | 'termos' | 'cookies' | 'faq';

export const PAGINAS: Record<PaginaLegal, string> = {
  privacidade: 'Política de Privacidade',
  termos: 'Termos de Uso',
  cookies: 'Política de Cookies',
  faq: 'Perguntas frequentes: preço, cancelamento e reembolso',
};

export const paginaDoEndereco = (hash: string): PaginaLegal | null => {
  const p = hash.replace(/^#/, '');
  return p in PAGINAS ? (p as PaginaLegal) : null;
};
