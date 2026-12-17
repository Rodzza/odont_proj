import { useEffect, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { lerSessao } from '../lib/api';

/**
 * Prévia de impressão em tela cheia. "Imprimir" abre a janela do navegador, onde dá para
 * imprimir ou "Salvar como PDF". Na impressão só esta folha aparece (o resto do app some).
 */
export function Impressao({ titulo, onFechar, children }: { titulo: string; onFechar: () => void; children: ReactNode }) {
  useEffect(() => {
    document.body.classList.add('imprimindo');
    const antes = document.title;
    document.title = titulo; // vira o nome sugerido do PDF
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && onFechar();
    window.addEventListener('keydown', esc);
    return () => {
      document.body.classList.remove('imprimindo');
      document.title = antes;
      window.removeEventListener('keydown', esc);
    };
  }, [titulo, onFechar]);

  return createPortal(
    <div className="impressao" role="dialog" aria-label={`Imprimir: ${titulo}`}>
      <div className="impressao-barra">
        <button type="button" className="botao" onClick={() => window.print()}>
          Imprimir ou salvar PDF
        </button>
        <button type="button" className="botao secundario" onClick={onFechar}>
          Fechar
        </button>
      </div>
      <article className="folha">
        <header className="folha-topo">
          <strong>{lerSessao()?.clinica ?? 'DentFlow'}</strong>
          <span>{titulo}</span>
        </header>
        {children}
        <footer className="folha-rodape">
          Impresso em {new Date().toLocaleString('pt-BR')} pelo DentFlow. Assinatura eletrônica simples colhida na tela, com data, hora, IP, aparelho e código de
          verificação do conteúdo. Arquive esta via assinada junto ao prontuário.
        </footer>
      </article>
    </div>,
    document.body,
  );
}
