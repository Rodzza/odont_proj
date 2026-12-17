import { useEffect, useState, type CSSProperties } from 'react';

/**
 * Tela de carregamento "aura": manchas de cor que giram e mudam de forma bem devagar,
 * com o dente da marca respirando no centro. Cobre a tela inteira.
 *
 * O CSS (.aura…) fica em index.html, porque a mesma animação aparece antes do
 * JavaScript carregar (#splash). Com "reduzir movimento" ligado no aparelho, tudo fica parado.
 *
 * Quando `ativo` passa a false, some com um esmaecer curto antes de sair da tela.
 */
export function AuraCarregando({ ativo, mensagem, detalhe }: { ativo: boolean; mensagem: string; detalhe?: string }) {
  const [visivel, setVisivel] = useState(ativo);
  // Mesma fase da animação do #splash (que começa no carregamento da página): a troca não "pula".
  const [fase] = useState(() => `-${Math.round(performance.now())}ms`);

  useEffect(() => {
    if (ativo) {
      setVisivel(true);
      return;
    }
    const t = window.setTimeout(() => setVisivel(false), 450);
    return () => window.clearTimeout(t);
  }, [ativo]);

  if (!ativo && !visivel) return null;
  return (
    <div
      className={`aura${ativo ? '' : ' saindo'}`}
      style={{ '--fase': fase } as CSSProperties}
      role="status"
      aria-live="polite"
      aria-hidden={!ativo || undefined}
    >
      <div className="aura-cores" aria-hidden="true">
        <i /><i /><i /><i />
      </div>
      <div className="aura-centro" aria-hidden="true">
        <span className="aura-halo" />
        <svg className="aura-dente" viewBox="0 0 24 24">
          <path d="M7.5 2.5c-3 0-4.8 2.4-4.4 5.8.3 2.6 1.4 4.3 2 6.6.6 2.4.6 7 2.6 7 1.8 0 1.6-4.7 3.1-6.1.7-.6 1.7-.6 2.4 0 1.5 1.4 1.3 6.1 3.1 6.1 2 0 2-4.6 2.6-7 .6-2.3 1.7-4 2-6.6.4-3.4-1.4-5.8-4.4-5.8-1.9 0-2.9 1-4.5 1s-2.6-1-4.5-1z" />
        </svg>
      </div>
      <p className="aura-msg">{mensagem}</p>
      {detalhe && <p className="aura-detalhe">{detalhe}</p>}
      <span className="aura-marca" aria-hidden="true">DentFlow</span>
    </div>
  );
}
