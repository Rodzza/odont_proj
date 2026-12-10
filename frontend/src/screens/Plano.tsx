import { useEffect, useState } from 'react';
import { api } from '../lib/api';
import { reais } from '../lib/dinheiro';
import { RecursoBloqueado } from '../components/Upgrade';
import { ValorDoMes } from '../components/ValorDoMes';
import { acimaDe, recursosBloqueados, type MeuPlano, type PlanoVenda } from '../lib/plano';
import './plano.css';

const SITUACAO: Record<MeuPlano['situacao'], string> = {
  ativa: 'em dia',
  pendente: 'pagamento em análise',
  atrasada: 'pagamento atrasado',
  suspensa: 'suspensa',
};

/** Tela Plano: plano atual, os três planos e o botão que leva ao pagamento da Stripe. */
export function Plano({ plano, aoMudar, retorno }: { plano: MeuPlano | null; aoMudar: () => void; retorno: string }) {
  const [ocupado, setOcupado] = useState('');
  const [erro, setErro] = useState('');
  const [ok, setOk] = useState(retorno);
  const [confirmando, setConfirmando] = useState<PlanoVenda | null>(null);

  useEffect(() => setOk(retorno), [retorno]);

  if (!plano) return <p className="muted">Carregando…</p>;

  const ir = async (caminho: string, corpo?: unknown) => {
    setErro('');
    setOk('');
    try {
      const r = await api<{ url: string | null; mensagem: string }>(caminho, { method: 'POST', body: corpo });
      if (r.url) {
        window.location.assign(r.url); // página de pagamento da Stripe
        return;
      }
      setOk(r.mensagem);
      aoMudar();
    } catch (e) {
      setErro((e as Error).message);
    } finally {
      setOcupado('');
    }
  };

  // Quem já assina troca na hora (sem nova página de pagamento): pede confirmação antes.
  const jaAssina = plano.pode_gerenciar && plano.situacao !== 'suspensa' && plano.plano !== 'fundador';
  const escolher = (p: PlanoVenda) => {
    setConfirmando(null);
    setOcupado(p.codigo);
    void ir('/plano/checkout', { plano: p.codigo });
  };

  const fim = plano.fim_periodo ? new Date(plano.fim_periodo).toLocaleDateString('pt-BR') : null;
  const suspensa = plano.situacao === 'suspensa';
  const bloqueados = recursosBloqueados(plano);
  const verPlanos = () => document.querySelector('.planos')?.scrollIntoView?.({ behavior: 'smooth', block: 'start' });

  return (
    <div className="pagina-plano">
      <header className="topo">
        <div>
          <h1 className="dia-titulo">Plano</h1>
          <p className="resumo">Assinatura mensal, sem fidelidade. Pagamento seguro pela Stripe.</p>
        </div>
      </header>

      <section className="caixa-cartao plano-atual" aria-label="Seu plano">
        <div>
          <span>Seu plano</span>
          <strong className="caixa-valor"> {plano.nome}</strong>
          <p className="caixa-formas">
            {plano.plano === 'fundador'
              ? 'Conta fundadora: tudo liberado, sem cobrança por enquanto.'
              : `Situação: ${SITUACAO[plano.situacao]}${fim && !suspensa ? ` · renova em ${fim}` : ''}`}
          </p>
        </div>
        {plano.pode_gerenciar && (
          <button type="button" className="botao secundario" disabled={!!ocupado} onClick={() => (setOcupado('portal'), void ir('/plano/portal'))}>
            {ocupado === 'portal' ? 'Abrindo…' : 'Cartão, notas e cancelamento'}
          </button>
        )}
      </section>

      <ValorDoMes />

      {ok && <p className="aviso" role="status">{ok}</p>}
      {erro && <p className="erro" role="alert">{erro}</p>}
      {confirmando && (
        <div className="aviso" role="status">
          <p>
            Mudar para o plano <strong>{confirmando.nome}</strong> ({reais(confirmando.preco)}/mês)?{' '}
            {acimaDe(confirmando.codigo, plano.plano) ? 'A diferença deste mês entra' : 'A diferença vira crédito'} no próximo pagamento.
          </p>
          <div className="orc-acoes">
            <button type="button" className="botao" onClick={() => escolher(confirmando)}>
              Confirmar mudança
            </button>
            <button type="button" className="botao secundario" onClick={() => setConfirmando(null)}>
              Voltar
            </button>
          </div>
        </div>
      )}
      {!plano.pagamento_configurado && <p className="aviso">A assinatura online ainda não está aberta. Em breve você poderá assinar por aqui.</p>}

      <div className="planos">
        {plano.planos.map((p) => {
          const atual = p.codigo === plano.plano && !suspensa;
          return (
            <article
              key={p.codigo}
              className={`plano-cartao${atual ? ' plano-cartao--atual' : ''}${p.codigo === 'profissional' ? ' plano-cartao--destaque' : ''}`}
            >
              {atual ? <span className="plano-selo">Seu plano</span> : p.codigo === 'profissional' && <span className="plano-selo">Mais escolhido</span>}
              <h2>{p.nome}</h2>
              {p.para_quem && <p className="plano-para">{p.para_quem}</p>}
              <span className="plano-preco">
                {reais(p.preco)} <small>/mês</small>
              </span>
              <ul>
                {p.destaques.map((d) => (
                  <li key={d}>{d}</li>
                ))}
              </ul>
              <button
                type="button"
                className={`botao${atual ? ' secundario' : ''}`}
                disabled={atual || !p.disponivel || !!ocupado}
                onClick={() => (jaAssina ? setConfirmando(p) : escolher(p))}
              >
                {ocupado === p.codigo ? 'Abrindo pagamento…' : atual ? 'Plano atual' : jaAssina ? `Mudar para ${p.nome}` : `Assinar ${p.nome}`}
              </button>
            </article>
          );
        })}
      </div>
      {bloqueados.length > 0 && (
        <>
          <h2 className="secao-plano">O que você libera subindo de plano</h2>
          <div className="bloqueados">
            {bloqueados.map((r) => (
              <RecursoBloqueado key={r} recurso={r} aoVerPlanos={verPlanos} />
            ))}
          </div>
        </>
      )}
      <p className="muted pequeno">Cartão de crédito. Preços em reais, por consultório. Cancele quando quiser.</p>
    </div>
  );
}
