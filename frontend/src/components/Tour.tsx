import { useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import type { PassoTour } from '../lib/ajuda';
import './tour.css';

const LARGURA = 320;
const MARGEM = 12;

function posicao(alvo: DOMRect | null): CSSProperties {
  if (!alvo) return { left: '50%', top: '50%', transform: 'translate(-50%, -50%)' };
  const w = window.innerWidth;
  const h = window.innerHeight;
  if (alvo.right + MARGEM + LARGURA <= w) {
    // Menu lateral (computador e tablet): cartão à direita do item.
    return { left: alvo.right + MARGEM, top: Math.min(Math.max(alvo.top, MARGEM), h - 260) };
  }
  const left = Math.min(Math.max(alvo.left + alvo.width / 2 - LARGURA / 2, MARGEM), w - LARGURA - MARGEM);
  // Menu embaixo (celular): cartão acima do item.
  return alvo.top > h / 2 ? { left, bottom: h - alvo.top + MARGEM } : { left, top: alvo.bottom + MARGEM };
}

/** Tour guiado: destaca cada item do menu e explica para que serve. */
export function Tour({ passos, aoTerminar }: { passos: PassoTour[]; aoTerminar: () => void }) {
  const [i, setI] = useState(0);
  const [rect, setRect] = useState<DOMRect | null>(null);
  const principal = useRef<HTMLButtonElement>(null);
  const passo = passos[i];
  const ultimo = i === passos.length - 1;

  const medir = useCallback(() => {
    const el = passo.alvo ? document.querySelector(`[data-tour="${passo.alvo}"]`) : null;
    const r = el?.getBoundingClientRect();
    setRect(r && r.width > 0 ? r : null); // escondido (ex.: rodapé no celular) = cartão no centro
  }, [passo]);

  useLayoutEffect(medir, [medir]);
  useEffect(() => {
    window.addEventListener('resize', medir);
    return () => window.removeEventListener('resize', medir);
  }, [medir]);
  useEffect(() => {
    principal.current?.focus();
  }, [i]);
  useEffect(() => {
    const tecla = (e: KeyboardEvent) => {
      if (e.key === 'Escape') aoTerminar();
      if (e.key === 'ArrowRight') setI((n) => Math.min(n + 1, passos.length - 1));
      if (e.key === 'ArrowLeft') setI((n) => Math.max(n - 1, 0));
    };
    window.addEventListener('keydown', tecla);
    return () => window.removeEventListener('keydown', tecla);
  }, [aoTerminar, passos.length]);

  return (
    <div className="tour" role="presentation">
      {rect ? (
        <div
          className="tour-foco"
          style={{ left: rect.left - 4, top: rect.top - 4, width: rect.width + 8, height: rect.height + 8 }}
          aria-hidden="true"
        />
      ) : (
        <div className="tour-fundo" aria-hidden="true" />
      )}
      <div className="tour-cartao" role="dialog" aria-modal="true" aria-labelledby="tour-titulo" style={{ ...posicao(rect), width: LARGURA }}>
        <span className="tour-contador">
          {i + 1} de {passos.length}
        </span>
        <h2 id="tour-titulo">{passo.titulo}</h2>
        <p>{passo.texto}</p>
        <div className="tour-acoes">
          {ultimo ? (
            <span />
          ) : (
            <button type="button" className="link" onClick={aoTerminar}>
              Pular tour
            </button>
          )}
          <span className="tour-nav">
            {i > 0 && (
              <button type="button" className="botao secundario" onClick={() => setI(i - 1)}>
                Voltar
              </button>
            )}
            <button ref={principal} type="button" className="botao" onClick={() => (ultimo ? aoTerminar() : setI(i + 1))}>
              {ultimo ? 'Começar a usar' : i === 0 ? 'Mostrar' : 'Próximo'}
            </button>
          </span>
        </div>
      </div>
    </div>
  );
}
