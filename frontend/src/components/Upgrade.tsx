import { RECURSOS_PAGOS, type Recurso } from '../lib/plano';
import './upgrade.css';

function Cadeado() {
  return (
    <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
      <rect x="5" y="10.5" width="14" height="10" rx="2.2" fill="none" stroke="currentColor" strokeWidth="1.8" />
      <path d="M8.5 10.5V8a3.5 3.5 0 0 1 7 0v2.5" fill="none" stroke="currentColor" strokeWidth="1.8" />
    </svg>
  );
}

/** Cartão de um recurso de plano superior: mostra o que ele resolve e convida ao upgrade. */
export function RecursoBloqueado({ recurso, aoVerPlanos }: { recurso: Recurso; aoVerPlanos: () => void }) {
  const r = RECURSOS_PAGOS[recurso];
  return (
    <article className="bloqueado">
      <span className="bloqueado-selo">
        <Cadeado /> Plano {r.plano}
      </span>
      <h3>{r.titulo}</h3>
      <p>{r.ganho}</p>
      <button type="button" className="link" onClick={aoVerPlanos}>
        Liberar no plano {r.plano}
      </button>
    </article>
  );
}

/** Faixa curta dentro de uma tela, apontando um recurso do plano superior ligado àquela tela. */
export function DicaUpgrade({ recurso, aoVerPlanos, aoFechar }: { recurso: Recurso; aoVerPlanos: () => void; aoFechar: () => void }) {
  const r = RECURSOS_PAGOS[recurso];
  return (
    <aside className="dica-upgrade" aria-label={`Recurso do plano ${r.plano}`}>
      <Cadeado />
      <span>
        <strong>{r.titulo}:</strong> {r.ganho}
      </span>
      <button type="button" className="link" onClick={aoVerPlanos}>
        Ver plano {r.plano}
      </button>
      <button type="button" className="dica-fechar" aria-label="Fechar dica" onClick={aoFechar}>
        ×
      </button>
    </aside>
  );
}

/** Botão de upgrade fixo no menu. */
export function BotaoUpgrade({ onClick }: { onClick: () => void }) {
  return (
    <button type="button" className="rail-item rail-upgrade" data-tour="upgrade" onClick={onClick}>
      <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
        <path d="M12 19V6M6.5 11.5 12 6l5.5 5.5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
      <span>
        <span className="rail-upgrade-longo">Fazer upgrade</span>
        <span className="rail-upgrade-curto">Upgrade</span>
      </span>
    </button>
  );
}
