/// <reference types="vitest/config" />
import react from '@vitejs/plugin-react';
import { defineConfig, loadEnv, type Plugin } from 'vite';

/**
 * Content-Security-Policy do app, montada no build com o endereço da API (VITE_API_URL).
 * Vai numa <meta> do index.html, então vale em qualquer hospedagem (Vercel, Cloudflare Pages)
 * sem precisar repetir o endereço da API no painel. O que a <meta> não cobre
 * (frame-ancestors, HSTS...) está em vercel.json e public/_headers.
 */
export function politicaDeConteudo(apiUrl: string | undefined): string {
  // Só a origem (protocolo + domínio + porta) do endereço da API; relativo (/api) = a própria origem.
  const origem = apiUrl?.trim().match(/^https?:\/\/[^/?#\s'";]+/i)?.[0];
  const api = origem ? ` ${origem}` : '';
  return [
    "default-src 'self'",
    "script-src 'self'",
    // React e a animação de carregamento (#splash no index.html) usam estilo inline.
    "style-src 'self' 'unsafe-inline'",
    // data: = QR Code da verificação em duas etapas; blob: = raio-X, logo e assinatura baixados com login.
    "img-src 'self' data: blob:",
    "font-src 'self' data:",
    `connect-src 'self'${api}`,
    "frame-src blob:", // PDF de anexo aberto na tela
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    // Só com API em https (em produção sempre): numa API local em http a regra quebraria o teste.
    ...(api.startsWith(' http:') ? [] : ['upgrade-insecure-requests']),
  ].join('; ');
}

function csp(apiUrl: string | undefined): Plugin {
  return {
    name: 'dentflow-csp',
    apply: 'build', // em desenvolvimento o Vite precisa de script inline e websocket (recarregar ao salvar)
    transformIndexHtml(html) {
      const meta = `<meta http-equiv="Content-Security-Policy" content="${politicaDeConteudo(apiUrl)}" />`;
      return html.replace(/<meta charset="UTF-8" \/>/i, (m) => `${m}\n    ${meta}`);
    },
  };
}

export default defineConfig(({ mode }) => {
  // loadEnv também lê VITE_API_URL das variáveis do painel (Vercel / Cloudflare Pages).
  const env = loadEnv(mode, '.', 'VITE_');
  return {
    plugins: [react(), csp(env.VITE_API_URL)],
    // Em desenvolvimento, /api vai para o backend local (uvicorn na porta 8000).
    server: { proxy: { '/api': { target: 'http://localhost:8000', rewrite: (p) => p.replace(/^\/api/, '') } } },
    test: { environment: 'jsdom', setupFiles: ['src/test/setup.ts'], include: ['src/**/*.test.{ts,tsx}'] },
  };
});
