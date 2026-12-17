import { abrirPreferenciasCookies } from '../lib/consentimento';
import { EMPRESA as E, falta } from '../lib/empresa';

/**
 * Rodapé com quem vende (Decreto 7.962/2013: nome, CPF/CNPJ, endereço e contato) e os links legais.
 * Os dados vêm de lib/empresa.ts. Os links abrem numa aba nova para não perder o que está sendo digitado.
 */
export function Rodape({ compacto = false }: { compacto?: boolean }) {
  const linhas = [E.razaoSocial, E.documento, E.endereco, E.email].filter((v) => !compacto || !falta(v));
  return (
    <footer className={`rodape${compacto ? ' rodape--compacto' : ''}`}>
      <p className="rodape-empresa">
        <strong>{E.marca}</strong>
        {linhas.map((l) => (
          <span key={l}> · {l}</span>
        ))}
      </p>
      <nav className="rodape-links" aria-label="Documentos legais">
        <a href="/#privacidade" target="_blank" rel="noopener">Privacidade</a>
        <a href="/#termos" target="_blank" rel="noopener">Termos de uso</a>
        <a href="/#cookies" target="_blank" rel="noopener">Cookies</a>
        <a href="/#faq" target="_blank" rel="noopener">Preço, cancelamento e reembolso</a>
        <button type="button" className="link" onClick={abrirPreferenciasCookies}>Preferências de cookies</button>
      </nav>
    </footer>
  );
}
