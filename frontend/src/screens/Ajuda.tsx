import { RecursoBloqueado } from '../components/Upgrade';
import { GUIA } from '../lib/ajuda';
import { recursosBloqueados, type MeuPlano } from '../lib/plano';
import './ajuda.css';

/** Tela Ajuda: como usar cada aba, rever o tour e o que os outros planos liberam. */
export function Ajuda({ plano, aoRever, aoVerPlanos }: { plano: MeuPlano | null; aoRever: () => void; aoVerPlanos: () => void }) {
  const bloqueados = recursosBloqueados(plano);
  return (
    <div className="pagina-ajuda">
      <header className="topo">
        <div>
          <h1 className="dia-titulo">Como usar o DentFlow</h1>
          <p className="resumo">O passo a passo de cada tela. Toque num tema para abrir.</p>
        </div>
        <button type="button" className="botao secundario" onClick={aoRever}>
          Rever o tour
        </button>
      </header>

      <div className="guia">
        {GUIA.map((s, n) => (
          <details key={s.id} className="guia-item" open={n === 0}>
            <summary>
              <strong>{s.titulo}</strong>
              <span className="muted">{s.resumo}</span>
            </summary>
            <ol>
              {s.passos.map((p) => (
                <li key={p}>{p}</li>
              ))}
            </ol>
          </details>
        ))}
      </div>

      {bloqueados.length > 0 && (
        <>
          <h2 className="secao-ajuda">Disponível em outros planos</h2>
          <div className="bloqueados">
            {bloqueados.map((r) => (
              <RecursoBloqueado key={r} recurso={r} aoVerPlanos={aoVerPlanos} />
            ))}
          </div>
        </>
      )}
    </div>
  );
}
