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

interface Reembolso {
  id: number;
  motivo: string;
  situacao: 'aberto' | 'aprovado' | 'negado';
  criado_em: string;
}
const SITUACAO_REEMBOLSO: Record<Reembolso['situacao'], string> = { aberto: 'em análise', aprovado: 'aprovado', negado: 'negado' };

const data = (iso: string | null | undefined) => (iso ? new Date(iso).toLocaleDateString('pt-BR') : null);
const diaDoMes = () => new Date().getDate();

/**
 * Tela Plano: plano atual, os três planos, formas de pagamento, cancelar e pedir reembolso.
 *
 * Regras de cobrança justa (auditoria LGPD/CDC de 14/12/2026):
 * - o card mostra o valor TOTAL mensal, e a confirmação repete valor, renovação automática e como cancelar;
 * - assinar só depois de marcar que leu as condições (o servidor também exige e guarda o aceite);
 * - cancelar fica ao lado de assinar, com o mesmo destaque, e é um clique de confirmação, sem retenção.
 */
export function Plano({ plano, aoMudar, retorno, secretaria = false }: { plano: MeuPlano | null; aoMudar: () => void; retorno: string; secretaria?: boolean }) {
  const [ocupado, setOcupado] = useState('');
  const [erro, setErro] = useState('');
  const [ok, setOk] = useState(retorno);
  const [confirmando, setConfirmando] = useState<PlanoVenda | null>(null);
  const [leu, setLeu] = useState(false);
  const [cancelando, setCancelando] = useState(false);

  useEffect(() => {
    setOk(retorno);
  }, [retorno]);

  if (!plano) return <p className="muted">Carregando…</p>;

  const ir = async (caminho: string, corpo?: unknown) => {
    setErro('');
    setOk('');
    try {
      const r = await api<{ url: string | null; mensagem: string }>(caminho, { method: 'POST', body: corpo });
      if (r.url) {
        window.location.assign(r.url); // página da Stripe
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

  // Quem já assina troca na hora (sem nova página de pagamento).
  const jaAssina = plano.pode_gerenciar && plano.situacao !== 'suspensa' && plano.plano !== 'fundador';
  const pedir = (p: PlanoVenda) => {
    setLeu(false);
    setCancelando(false);
    setConfirmando(p);
  };
  const escolher = (p: PlanoVenda) => {
    setConfirmando(null);
    setOcupado(p.codigo);
    void ir('/plano/checkout', { plano: p.codigo, aceite_condicoes: true });
  };

  const fim = data(plano.fim_periodo);
  const suspensa = plano.situacao === 'suspensa';
  const pago = jaAssina;
  const atual = plano.planos.find((p) => p.codigo === plano.plano);
  const bloqueados = recursosBloqueados(plano);
  const verPlanos = () => document.querySelector('.planos')?.scrollIntoView?.({ behavior: 'smooth', block: 'start' });

  return (
    <div className="pagina-plano">
      <header className="topo">
        <div>
          <h1 className="dia-titulo">Plano</h1>
          <p className="resumo">Assinatura mensal, sem fidelidade e sem multa para cancelar. Pagamento seguro pela Stripe.</p>
        </div>
      </header>

      <section className="caixa-cartao plano-atual" aria-label="Seu plano">
        <div>
          <span>Seu plano</span>
          <strong className="caixa-valor"> {plano.nome}</strong>
          <p className="caixa-formas">
            {plano.plano === 'fundador'
              ? 'Conta fundadora: tudo liberado, sem cobrança por enquanto.'
              : `Situação: ${SITUACAO[plano.situacao]}`}
          </p>
          {pago && !plano.cancelamento_agendado && atual && (
            <p className="caixa-formas plano-renovacao">
              Renova automaticamente{fim ? ` em ${fim}` : ' todo mês'} por <strong>{reais(atual.preco)}</strong> no cartão.
            </p>
          )}
          {pago && plano.cancelamento_agendado && (
            <p className="caixa-formas plano-renovacao">
              Cancelada: você usa até <strong>{data(plano.cancela_em) ?? fim ?? 'o fim do período pago'}</strong> e não será cobrado de novo.
            </p>
          )}
        </div>
        {plano.pode_gerenciar && !secretaria && (
          <div className="plano-gerenciar">
            <button type="button" className="botao secundario" disabled={!!ocupado} onClick={() => (setOcupado('portal'), void ir('/plano/portal'))}>
              {ocupado === 'portal' ? 'Abrindo…' : 'Cartão e notas'}
            </button>
            {pago && !plano.cancelamento_agendado && (
              <button type="button" className="botao secundario" disabled={!!ocupado} onClick={() => (setConfirmando(null), setCancelando(true))}>
                Cancelar assinatura
              </button>
            )}
            {pago && plano.cancelamento_agendado && (
              <button type="button" className="botao secundario" disabled={!!ocupado} onClick={() => (setOcupado('reativar'), void ir('/plano/reativar'))}>
                Desfazer cancelamento
              </button>
            )}
          </div>
        )}
      </section>

      {secretaria && <p className="aviso">Só o dentista responsável assina, troca ou cancela o plano.</p>}

      {cancelando && (
        <div className="aviso plano-confirmar" role="group" aria-label="Confirmar cancelamento">
          <p>
            <strong>Cancelar a assinatura?</strong> Você continua usando até {fim ?? 'o fim do período já pago'} e não será cobrado de
            novo. Sem multa. Seus dados continuam disponíveis para consulta e exportação.
          </p>
          <div className="orc-acoes">
            <button type="button" className="botao" onClick={() => (setCancelando(false), setOcupado('cancelar'), void ir('/plano/cancelar'))}>
              Confirmar cancelamento
            </button>
            <button type="button" className="botao secundario" onClick={() => setCancelando(false)}>
              Voltar
            </button>
          </div>
        </div>
      )}

      <ValorDoMes />

      {ok && <p className="aviso" role="status">{ok}</p>}
      {erro && <p className="erro" role="alert">{erro}</p>}
      {confirmando && (
        <div className="aviso plano-confirmar" role="group" aria-label="Confirmar assinatura">
          <p>
            <strong>
              {jaAssina ? `Mudar para o plano ${confirmando.nome}` : `Assinar o plano ${confirmando.nome}`}: {reais(confirmando.preco)} por mês
            </strong>
          </p>
          <ul>
            {jaAssina ? (
              <li>
                {acimaDe(confirmando.codigo, plano.plano) ? 'A diferença proporcional deste mês é cobrada agora' : 'A diferença proporcional vira crédito'} no
                mesmo cartão. Depois, {reais(confirmando.preco)} por mês.
              </li>
            ) : (
              <li>Valor total: {reais(confirmando.preco)} hoje, no cartão de crédito. Sem taxa de adesão nem taxa extra.</li>
            )}
            <li>
              <strong>Renova automaticamente todo mês</strong>
              {jaAssina ? '' : ` (todo dia ${diaDoMes()})`} por {reais(confirmando.preco)}, até você cancelar.
            </li>
            <li>Cancele quando quiser em Plano → Cancelar assinatura, sem multa. Desistiu em até 7 dias da primeira assinatura? Devolvemos tudo.</li>
          </ul>
          <label className="plano-aceite">
            <input type="checkbox" checked={leu} onChange={(e) => setLeu(e.target.checked)} />
            <span>
              Li e concordo com o valor, a renovação automática e os{' '}
              <a href="/#termos" target="_blank" rel="noopener">Termos de Uso</a> (veja também{' '}
              <a href="/#faq" target="_blank" rel="noopener">cancelamento e reembolso</a>).
            </span>
          </label>
          <div className="orc-acoes">
            <button type="button" className="botao" disabled={!leu} onClick={() => escolher(confirmando)}>
              {jaAssina ? 'Confirmar mudança' : 'Ir para o pagamento'}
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
          const eAtual = p.codigo === plano.plano && !suspensa;
          return (
            <article
              key={p.codigo}
              className={`plano-cartao${eAtual ? ' plano-cartao--atual' : ''}${p.codigo === 'profissional' ? ' plano-cartao--destaque' : ''}`}
            >
              {eAtual ? <span className="plano-selo">Seu plano</span> : p.codigo === 'profissional' && <span className="plano-selo">Mais escolhido</span>}
              <h2>{p.nome}</h2>
              {p.para_quem && <p className="plano-para">{p.para_quem}</p>}
              <span className="plano-preco">
                {reais(p.preco)} <small>/mês</small>
              </span>
              <small className="plano-total">Total cobrado: {reais(p.preco)} por mês, no cartão. Sem taxa de adesão. Renova todo mês até você cancelar.</small>
              <ul>
                {p.destaques.map((d) => (
                  <li key={d}>{d}</li>
                ))}
              </ul>
              {!secretaria && (
                <button
                  type="button"
                  className={`botao${eAtual ? ' secundario' : ''}`}
                  disabled={eAtual || !p.disponivel || !!ocupado}
                  onClick={() => pedir(p)}
                >
                  {ocupado === p.codigo ? 'Abrindo pagamento…' : eAtual ? 'Plano atual' : jaAssina ? `Mudar para ${p.nome}` : `Assinar ${p.nome}`}
                </button>
              )}
            </article>
          );
        })}
      </div>

      <section className="plano-formas" aria-label="Formas de pagamento">
        <h2 className="secao-plano">Formas de pagamento</h2>
        <dl>
          <div>
            <dt>Cartão de crédito</dt>
            <dd>Aceito. Cobrança automática todo mês, no mesmo dia da assinatura, pelo valor do plano. Sem juros e sem taxa extra.</dd>
          </div>
          <div>
            <dt>Pix</dt>
            <dd>Ainda não aceitamos.</dd>
          </div>
          <div>
            <dt>Boleto</dt>
            <dd>Ainda não aceitamos.</dd>
          </div>
        </dl>
      </section>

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

      {plano.pode_gerenciar && !secretaria && <PedirReembolso />}

      <p className="muted pequeno">
        Preços em reais, por consultório, com tudo incluído. Dúvidas sobre cobrança, cancelamento e reembolso:{' '}
        <a href="/#faq" target="_blank" rel="noopener">perguntas frequentes</a>.
      </p>
    </div>
  );
}

function PedirReembolso() {
  const [pedidos, setPedidos] = useState<Reembolso[]>([]);
  const [abrir, setAbrir] = useState(false);
  const [motivo, setMotivo] = useState('');
  const [msg, setMsg] = useState('');
  const [erro, setErro] = useState('');

  useEffect(() => {
    api<Reembolso[]>('/plano/reembolsos').then(setPedidos).catch(() => {});
  }, []);

  const enviar = async () => {
    setErro('');
    try {
      const p = await api<Reembolso>('/plano/reembolso', { method: 'POST', body: { motivo } });
      setPedidos((l) => [p, ...l]);
      setMsg(`Pedido nº ${p.id} registrado. Respondemos pelo seu e-mail no prazo das perguntas frequentes.`);
      setMotivo('');
      setAbrir(false);
    } catch (e) {
      setErro((e as Error).message);
    }
  };

  return (
    <section className="plano-reembolso" aria-label="Reembolso">
      <h2 className="secao-plano">Reembolso</h2>
      <p className="muted">
        Desistiu em até 7 dias da primeira assinatura ou foi cobrado errado? Peça aqui. Regras e prazos nas{' '}
        <a href="/#faq" target="_blank" rel="noopener">perguntas frequentes</a>.
      </p>
      {msg && <p className="aviso" role="status">{msg}</p>}
      {!abrir ? (
        <button type="button" className="botao secundario" onClick={() => (setAbrir(true), setMsg(''))}>
          Pedir reembolso
        </button>
      ) : (
        <div className="campo">
          <label htmlFor="motivo-reembolso">Conte o motivo (ex.: desisti, cobrança em duplicidade)</label>
          <textarea id="motivo-reembolso" rows={3} maxLength={1000} value={motivo} onChange={(e) => setMotivo(e.target.value)} />
          {erro && <p className="erro" role="alert">{erro}</p>}
          <div className="orc-acoes">
            <button type="button" className="botao" disabled={motivo.trim().length < 5} onClick={() => void enviar()}>
              Enviar pedido
            </button>
            <button type="button" className="botao secundario" onClick={() => setAbrir(false)}>
              Voltar
            </button>
          </div>
        </div>
      )}
      {pedidos.length > 0 && (
        <ul className="plano-pedidos">
          {pedidos.map((p) => (
            <li key={p.id}>
              Pedido nº {p.id} de {data(p.criado_em)}: {SITUACAO_REEMBOLSO[p.situacao]}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
