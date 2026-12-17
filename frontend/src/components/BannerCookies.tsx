import { useEffect, useState } from 'react';
import { aceitarTudo, aoAbrirPreferencias, lerEscolha, recusarOpcionais, salvarEscolha } from '../lib/consentimento';
import './banner-cookies.css';

/**
 * Aviso de cookies com escolha real: "Recusar opcionais" e "Aceitar todos" com o mesmo destaque.
 * Nada opcional roda antes da escolha (lib/consentimento). Reabre pelo rodapé.
 */
export function BannerCookies() {
  const [aberto, setAberto] = useState(() => lerEscolha() === null);
  const [detalhes, setDetalhes] = useState(false);
  const [prefs, setPrefs] = useState(() => lerEscolha()?.preferencias ?? false);

  useEffect(
    () =>
      aoAbrirPreferencias(() => {
        setPrefs(lerEscolha()?.preferencias ?? false);
        setDetalhes(true);
        setAberto(true);
      }),
    [],
  );

  if (!aberto) return null;
  const fechar = (f: () => void) => () => {
    f();
    setAberto(false);
    setDetalhes(false);
  };

  return (
    <section className="banner-cookies" role="region" aria-label="Aviso de cookies">
      <div className="banner-cookies-texto">
        <strong>Cookies e privacidade</strong>
        <p>
          O DentFlow não usa Analytics, Pixel nem outro rastreador. Usamos só o necessário para você entrar no sistema e, se você
          aceitar, guardamos preferências de tela (como o menu recolhido).{' '}
          <a href="/#cookies" target="_blank" rel="noopener">Política de Cookies</a> ·{' '}
          <a href="/#privacidade" target="_blank" rel="noopener">Política de Privacidade</a>
        </p>
        {detalhes && (
          <fieldset className="banner-cookies-opcoes">
            <legend className="sr-only">Escolha por tipo</legend>
            <label>
              <input type="checkbox" checked disabled /> <span><strong>Essenciais</strong>: login e esta escolha. Sempre ligados.</span>
            </label>
            <label>
              <input type="checkbox" checked={prefs} onChange={(e) => setPrefs(e.target.checked)} />{' '}
              <span><strong>Preferências</strong>: lembrar o menu recolhido e a visão do odontograma.</span>
            </label>
            <label>
              <input type="checkbox" checked={false} disabled /> <span><strong>Estatística e marketing</strong>: não usamos.</span>
            </label>
          </fieldset>
        )}
      </div>
      <div className="banner-cookies-acoes">
        <button type="button" className="botao secundario" onClick={fechar(recusarOpcionais)}>Recusar opcionais</button>
        <button type="button" className="botao secundario" onClick={fechar(aceitarTudo)}>Aceitar todos</button>
        {detalhes ? (
          <button type="button" className="link" onClick={fechar(() => salvarEscolha({ preferencias: prefs, estatisticas: false }))}>
            Salvar minha escolha
          </button>
        ) : (
          <button type="button" className="link" onClick={() => setDetalhes(true)}>Personalizar</button>
        )}
      </div>
    </section>
  );
}
