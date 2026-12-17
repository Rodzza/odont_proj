import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  api,
  type CategoriaDespesa,
  type ConsultaPainel,
  type Despesa,
  type DespesaIn,
  type FichaItem,
  type Material,
  type PainelMes,
  type Procedimento,
} from '../lib/api';
import { dataCurta, lerReais, paraCampo, reais } from '../lib/dinheiro';
import { isoDia } from '../lib/formato';
import { lerQtd } from '../lib/gestao';
import { AVISO_SEM_PERMISSAO } from '../lib/permissoes';
import { FormaPagamento } from './Orcamentos';
import './gestao.css';

const CATEGORIAS: Record<CategoriaDespesa, string> = {
  aluguel: 'Aluguel',
  pessoal: 'Pessoal',
  material: 'Material',
  laboratorio: 'Laboratório',
  contas: 'Água, luz, internet',
  impostos: 'Impostos',
  equipamento: 'Equipamento',
  marketing: 'Marketing',
  outros: 'Outros',
};

const STATUS: Record<string, string> = { agendada: 'Agendada', confirmada: 'Confirmada', atendida: 'Atendida' };
const ORIGEM: Record<string, string> = {
  tabela: 'pela tabela',
  orcamento: 'no orçamento',
  sem_preco: 'sem preço',
  definido: '',
};

const chaveMes = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
const nomeMes = (d: Date) => d.toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' });
const qtd = (n: number) => n.toLocaleString('pt-BR', { maximumFractionDigits: 3 });

export function MesNav({ mes, onMudar }: { mes: Date; onMudar: (d: Date) => void }) {
  const muda = (n: number) => onMudar(new Date(mes.getFullYear(), mes.getMonth() + n, 1));
  return (
    <div className="gestao-mes">
      <button type="button" className="semana-seta" aria-label="Mês anterior" onClick={() => muda(-1)}>
        ‹
      </button>
      <strong>{nomeMes(mes)}</strong>
      <button type="button" className="semana-seta" aria-label="Próximo mês" onClick={() => muda(1)}>
        ›
      </button>
    </div>
  );
}

function Erro({ texto }: { texto: string }) {
  return texto ? (
    <p className="erro" role="alert">
      {texto}
    </p>
  ) : null;
}

// ---------- Painel do mês ----------

export function PainelDoMes({ mes, onMes, onIrPara, pode = true }: { mes: Date; onMes: (d: Date) => void; onIrPara: (aba: 'materiais' | 'despesas') => void; pode?: boolean }) {
  const [p, setP] = useState<PainelMes | null>(null);
  const [margem, setMargem] = useState('30');
  const [atend, setAtend] = useState('');
  const [erro, setErro] = useState('');
  const [recebendo, setRecebendo] = useState<ConsultaPainel | null>(null);
  const chave = chaveMes(mes);
  const carregar = useCallback(() => {
    const m = Math.min(90, Math.max(0, Number(margem) || 0));
    const a = Number(atend) >= 1 ? `&atendimentos=${Math.round(Number(atend))}` : '';
    api<PainelMes>(`/painel?mes=${chave}&margem=${m}${a}`)
      .then((r) => {
        setP(r);
        setErro('');
      })
      .catch((e: Error) => setErro(e.message));
  }, [chave, margem, atend]);
  useEffect(carregar, [carregar]);
  const estornar = async (c: ConsultaPainel) => {
    if (!window.confirm(`Estornar o pagamento de ${c.paciente_nome}? A consulta volta para "a receber".`)) return;
    try {
      await api(`/consultas/${c.id}/estornar`, { method: 'POST' });
      carregar();
    } catch (e) {
      setErro((e as Error).message);
    }
  };


  const total = p ? Math.max(p.previsao + p.pode_entrar, 1) : 1;
  const aReceber = p ? p.a_receber_parcelas + p.a_receber_consultas : 0;
  const totalCompra = p?.comprar.reduce((s, c) => s + c.custo_estimado, 0) ?? 0;

  return (
    <div className="gestao">
      <MesNav mes={mes} onMudar={onMes} />
      <Erro texto={erro} />

      <div className="caixa">
        <section className="caixa-cartao">
          <span>Já recebido</span>
          <strong className="caixa-valor">{p ? reais(p.recebido) : '…'}</strong>
          {p && (
            <p className="caixa-formas">
              Parcelas {reais(p.recebido_parcelas)} · Consultas {reais(p.recebido_consultas)}
            </p>
          )}
        </section>
        <section className="caixa-cartao">
          <span>Previsão do mês</span>
          <strong className="caixa-valor">{p ? reais(p.previsao) : '…'}</strong>
          {p && (
            <p className="caixa-formas">
              Falta entrar {reais(aReceber)}
              {p.pode_entrar > 0 && ` · +${reais(p.pode_entrar)} se as agendadas confirmarem`}
            </p>
          )}
        </section>
        <section className="caixa-cartao">
          <span>Despesas do mês</span>
          <strong className="caixa-valor">{p ? reais(p.despesas) : '…'}</strong>
          {p && (
            <p className="caixa-formas">
              Fixas {reais(p.despesas_fixas)} ·{' '}
              <button type="button" className="link pequeno gestao-link" onClick={() => onIrPara('despesas')}>
                lançar despesa
              </button>
            </p>
          )}
        </section>
        <section className={`caixa-cartao ${p && p.saldo_previsto < 0 ? 'caixa-cartao--alerta' : 'gestao-saldo'}`}>
          <span>Sobra prevista</span>
          <strong className="caixa-valor">{p ? reais(p.saldo_previsto) : '…'}</strong>
          <p className="caixa-formas">Previsão menos despesas do mês</p>
        </section>
      </div>

      {p && (
        <div className="gestao-barra" aria-label="Composição da previsão do mês">
          <div className="gestao-barra-trilho">
            <span className="gestao-barra--recebido" style={{ width: `${(p.recebido / total) * 100}%` }} />
            <span className="gestao-barra--receber" style={{ width: `${(aReceber / total) * 100}%` }} />
            <span className="gestao-barra--pode" style={{ width: `${(p.pode_entrar / total) * 100}%` }} />
          </div>
          <ul className="gestao-legenda">
            <li>
              <i className="gestao-barra--recebido" /> Recebido {reais(p.recebido)}
            </li>
            <li>
              <i className="gestao-barra--receber" /> Confirmado a receber {reais(aReceber)}
            </li>
            <li>
              <i className="gestao-barra--pode" /> Agendado, falta confirmar {reais(p.pode_entrar)}
            </li>
          </ul>
        </div>
      )}

      {p && (
        <>
          <h3 className="secao">Consultas do mês</h3>
          {p.consultas.length === 0 ? (
            <p className="muted">Nenhuma consulta marcada neste mês. Quando o paciente confirmar na agenda, o valor entra na previsão.</p>
          ) : (
            <ul className="gestao-lista">
              {p.consultas.map((c) => (
                <li key={c.id}>
                  <span className="conta-data">
                    {dataCurta(c.inicio.slice(0, 10))} {c.inicio.slice(11, 16)}
                  </span>
                  <span className="conta-quem">
                    <strong>{c.paciente_nome}</strong>
                    <small className="muted">
                      {c.procedimento ?? 'Sem procedimento'} · <span className={`gestao-status gestao-status--${c.status}`}>{STATUS[c.status] ?? c.status}</span>
                      {c.custo_material > 0 && ` · material ${reais(c.custo_material)}`}
                    </small>
                  </span>
                  <span className="num conta-valor">
                    {c.origem === 'orcamento' ? '—' : reais(c.valor)}
                    {ORIGEM[c.origem] && <small className="muted gestao-origem">{ORIGEM[c.origem]}</small>}
                  </span>
                  <span className="conta-acoes">
                    {c.pago_em ? (
                      <>
                        <span className="ok pequeno">Pago</span>{' '}
                        {pode && (
                          <button type="button" className="link pequeno" onClick={() => void estornar(c)}>
                            Estornar
                          </button>
                        )}
                      </>
                    ) : pode && c.valor > 0 && c.status !== 'agendada' ? (
                      <button type="button" className="botao pequeno-botao" onClick={() => setRecebendo(c)}>
                        Receber
                      </button>
                    ) : null}
                  </span>
                </li>
              ))}
            </ul>
          )}

          <h3 className="secao">Materiais a comprar</h3>
          {p.comprar.length === 0 ? (
            <p className="muted">
              Nada a comprar para os atendimentos marcados.{' '}
              <button type="button" className="link" onClick={() => onIrPara('materiais')}>
                Cadastrar materiais e estoque
              </button>
            </p>
          ) : (
            <>
              <ul className="gestao-lista gestao-lista--compras">
                {p.comprar.map((c) => (
                  <li key={c.material_id}>
                    <span className="conta-quem">
                      <strong>{c.nome}</strong>
                      <small className="muted">
                        Tem {qtd(c.estoque)} {c.unidade} · vai usar {qtd(c.consumo_previsto)} · mínimo {qtd(c.estoque_minimo)}
                      </small>
                    </span>
                    <span className="num">
                      Comprar {qtd(c.comprar)} {c.unidade}
                    </span>
                    <span className="num conta-valor">{c.custo_estimado ? reais(c.custo_estimado) : '—'}</span>
                  </li>
                ))}
              </ul>
              <p className="gestao-total">
                Total estimado <strong className="num">{reais(totalCompra)}</strong>
              </p>
            </>
          )}
          <p className="muted pequeno">
            Material que os atendimentos de {nomeMes(mes)} vão gastar: <strong>{reais(p.material_previsto)}</strong>
          </p>

          <h3 className="secao">Preço viável por atendimento</h3>
          <p className="muted pequeno">
            Mínimo = material do procedimento + despesas fixas do mês ({reais(p.despesas_fixas)}) divididas por {p.atendimentos_base}{' '}
            {p.atendimentos_base === 1 ? 'atendimento' : 'atendimentos'}. Sugerido = mínimo com a margem que você quer.
          </p>
          <div className="gestao-controles">
            <label className="campo">
              <span>Margem desejada (%)</span>
              <input inputMode="numeric" value={margem} onChange={(e) => setMargem(e.target.value.replace(/\D/g, '').slice(0, 2))} />
            </label>
            <label className="campo">
              <span>Atendimentos por mês</span>
              <input inputMode="numeric" value={atend} placeholder={String(p.atendimentos_base)} onChange={(e) => setAtend(e.target.value.replace(/\D/g, '').slice(0, 4))} />
            </label>
          </div>
          <div className="gestao-tabela-rolagem">
            <table className="gestao-tabela">
              <thead>
                <tr>
                  <th>Procedimento</th>
                  <th className="num">Preço atual</th>
                  <th className="num">Material</th>
                  <th className="num">Custo fixo</th>
                  <th className="num">Mínimo</th>
                  <th className="num">Sugerido</th>
                  <th className="num">Sobra hoje</th>
                </tr>
              </thead>
              <tbody>
                {p.precos.map((x) => {
                  const abaixo = x.valor > 0 && x.valor < x.minimo;
                  return (
                    <tr key={x.procedimento_id} className={abaixo ? 'gestao-abaixo' : ''}>
                      <td>
                        {x.nome}
                        {!x.tem_ficha && <small className="muted"> · sem materiais</small>}
                      </td>
                      <td className="num">{x.valor ? reais(x.valor) : 'definir'}</td>
                      <td className="num">{reais(x.custo_material)}</td>
                      <td className="num">{reais(x.custo_fixo)}</td>
                      <td className="num">{reais(x.minimo)}</td>
                      <td className="num">
                        <strong>{reais(x.sugerido)}</strong>
                      </td>
                      <td className="num">{x.margem_atual === null ? '—' : `${x.margem_atual.toLocaleString('pt-BR')}%`}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {p.precos.some((x) => x.valor > 0 && x.valor < x.minimo) && (
            <p className="aviso pequeno">Os procedimentos em vermelho estão cobrando menos do que custam. Ajuste em Tabela de preços.</p>
          )}
        </>
      )}

      {recebendo && (
        <ReceberConsulta
          consulta={recebendo}
          onFechar={() => setRecebendo(null)}
          onFeito={() => {
            setRecebendo(null);
            carregar();
          }}
        />
      )}
    </div>
  );
}

function ReceberConsulta({ consulta, onFechar, onFeito }: { consulta: ConsultaPainel; onFechar: () => void; onFeito: () => void }) {
  const [forma, setForma] = useState('pix');
  const [data, setData] = useState(isoDia(new Date()));
  const [erro, setErro] = useState('');
  const enviar = async (e: FormEvent) => {
    e.preventDefault();
    try {
      await api(`/consultas/${consulta.id}/receber`, { method: 'POST', body: { forma, pago_em: data } });
      onFeito();
    } catch (err) {
      setErro((err as Error).message);
    }
  };
  return (
    <div className="painel-fundo" onClick={onFechar}>
      <form className="painel" role="dialog" aria-label="Receber consulta" onSubmit={enviar} onClick={(e) => e.stopPropagation()}>
        <header className="painel-topo">
          <div>
            <h2>Receber {reais(consulta.valor)}</h2>
            <p className="muted">
              {consulta.paciente_nome}, {consulta.procedimento ?? 'consulta'} de {dataCurta(consulta.inicio.slice(0, 10))}
            </p>
          </div>
          <button type="button" className="fechar" aria-label="Fechar" onClick={onFechar}>
            ×
          </button>
        </header>
        <FormaPagamento valor={forma} onMudar={setForma} />
        <label className="campo">
          <span>Data do pagamento</span>
          <input type="date" required max={isoDia(new Date())} value={data} onChange={(e) => setData(e.target.value)} />
        </label>
        <Erro texto={erro} />
        <button type="submit" className="botao">
          Registrar pagamento
        </button>
      </form>
    </div>
  );
}

// ---------- Despesas ----------

const vazia = (mes: Date): { descricao: string; categoria: CategoriaDespesa; valor: string; data: string; recorrente: boolean } => {
  const hoje = new Date();
  const mesmoMes = hoje.getFullYear() === mes.getFullYear() && hoje.getMonth() === mes.getMonth();
  return { descricao: '', categoria: 'outros', valor: '', data: isoDia(mesmoMes ? hoje : mes), recorrente: false };
};

export function Despesas({ mes, onMes, pode = true }: { mes: Date; onMes: (d: Date) => void; pode?: boolean }) {
  const [lista, setLista] = useState<Despesa[] | null>(null);
  const [form, setForm] = useState(() => vazia(mes));
  const [erro, setErro] = useState('');
  const chave = chaveMes(mes);

  const carregar = useCallback(() => {
    api<Despesa[]>(`/despesas?mes=${chave}`)
      .then(setLista)
      .catch((e: Error) => setErro(e.message));
  }, [chave]);
  useEffect(carregar, [carregar]);
  useEffect(() => {
    setForm(vazia(mes));
  }, [mes]);

  const salvar = async (e: FormEvent) => {
    e.preventDefault();
    const valor = lerReais(form.valor);
    if (!valor) return setErro('Informe o valor da despesa.');
    setErro('');
    const corpo: DespesaIn = { descricao: form.descricao, categoria: form.categoria, valor, data: form.data, recorrente: form.recorrente };
    try {
      await api('/despesas', { method: 'POST', body: corpo });
      setForm(vazia(mes));
      carregar();
    } catch (err) {
      setErro((err as Error).message);
    }
  };

  const excluir = async (d: Despesa) => {
    const repete = d.recorrente && d.data.slice(0, 7) < chave;
    const pergunta = repete ? `Parar de contar "${d.descricao}" a partir deste mês? Os meses anteriores continuam iguais.` : `Excluir "${d.descricao}"?`;
    if (!window.confirm(pergunta)) return;
    try {
      await api(`/despesas/${d.id}/excluir?mes=${chave}`, { method: 'POST' });
      carregar();
    } catch (err) {
      setErro((err as Error).message);
    }
  };

  const total = lista?.reduce((s, d) => s + d.valor, 0) ?? 0;

  return (
    <div className="gestao">
      <MesNav mes={mes} onMudar={onMes} />
      {!pode && <p className="aviso pequeno">{AVISO_SEM_PERMISSAO}</p>}
      {/* Sem autorização do dentista: tudo fica só para ver (o servidor também recusa). */}
      <fieldset className="sem-moldura" disabled={!pode}>
      <form className="gestao-form" onSubmit={salvar}>
        <label className="campo gestao-form-largo">
          <span>Despesa</span>
          <input required minLength={2} maxLength={160} value={form.descricao} placeholder="Ex.: Aluguel da sala" onChange={(e) => setForm({ ...form, descricao: e.target.value })} />
        </label>
        <label className="campo">
          <span>Categoria</span>
          <select value={form.categoria} onChange={(e) => setForm({ ...form, categoria: e.target.value as CategoriaDespesa })}>
            {Object.entries(CATEGORIAS).map(([id, nome]) => (
              <option key={id} value={id}>
                {nome}
              </option>
            ))}
          </select>
        </label>
        <label className="campo">
          <span>Valor (R$)</span>
          <input required inputMode="decimal" value={form.valor} placeholder="0,00" onChange={(e) => setForm({ ...form, valor: e.target.value })} />
        </label>
        <label className="campo">
          <span>Data</span>
          <input type="date" required value={form.data} onChange={(e) => setForm({ ...form, data: e.target.value })} />
        </label>
        <label className="gestao-check">
          <input type="checkbox" checked={form.recorrente} onChange={(e) => setForm({ ...form, recorrente: e.target.checked })} />
          Repete todo mês
        </label>
        <button type="submit" className="botao">
          Lançar
        </button>
      </form>
      <Erro texto={erro} />

      {lista && lista.length === 0 && <p className="muted">Nenhuma despesa neste mês. Comece pelas fixas: aluguel, salários, contas.</p>}
      {lista && lista.length > 0 && (
        <>
          <ul className="gestao-lista">
            {lista.map((d) => (
              <li key={d.id}>
                <span className="conta-data">{d.recorrente ? 'Todo mês' : dataCurta(d.data)}</span>
                <span className="conta-quem">
                  <strong>{d.descricao}</strong>
                  <small className="muted">{CATEGORIAS[d.categoria] ?? d.categoria}</small>
                </span>
                <span className="num conta-valor">{reais(d.valor)}</span>
                <span className="conta-acoes">
                  <button type="button" className="link pequeno" onClick={() => void excluir(d)}>
                    {d.recorrente && d.data.slice(0, 7) < chave ? 'Parar' : 'Excluir'}
                  </button>
                </span>
              </li>
            ))}
          </ul>
          <p className="gestao-total">
            Total do mês <strong className="num">{reais(total)}</strong>
          </p>
        </>
      )}
      </fieldset>
    </div>
  );
}

// ---------- Materiais e ficha técnica ----------

export function Materiais({ pode = true }: { pode?: boolean }) {
  const [lista, setLista] = useState<Material[] | null>(null);
  const [erro, setErro] = useState('');
  const [novo, setNovo] = useState({ nome: '', unidade: 'un', custo: '', estoque: '', minimo: '' });
  const [comprando, setComprando] = useState<Material | null>(null);
  const [salvo, setSalvo] = useState<number | null>(null);

  const carregar = () =>
    api<Material[]>('/materiais')
      .then(setLista)
      .catch((e: Error) => setErro(e.message));
  useEffect(() => {
    void carregar();
  }, []);

  const corpo = (m: Material) => ({ nome: m.nome, unidade: m.unidade, custo: m.custo, estoque: m.estoque, estoque_minimo: m.estoque_minimo, ativo: m.ativo });
  const salvar = async (m: Material, campo: Partial<Material>) => {
    setErro('');
    try {
      const atual = await api<Material>(`/materiais/${m.id}`, { method: 'PUT', body: { ...corpo(m), ...campo } });
      setLista((l) => l?.map((x) => (x.id === m.id ? atual : x)) ?? null);
      setSalvo(m.id);
    } catch (e) {
      setErro((e as Error).message);
    }
  };

  const criar = async (e: FormEvent) => {
    e.preventDefault();
    const custo = lerReais(novo.custo || '0');
    const estoque = lerQtd(novo.estoque || '0');
    const minimo = lerQtd(novo.minimo || '0');
    if (custo === null || estoque === null || minimo === null) return setErro('Confira custo, estoque e mínimo.');
    try {
      await api('/materiais', { method: 'POST', body: { nome: novo.nome, unidade: novo.unidade || 'un', custo, estoque, estoque_minimo: minimo } });
      setNovo({ nome: '', unidade: 'un', custo: '', estoque: '', minimo: '' });
      setErro('');
      void carregar();
    } catch (err) {
      setErro((err as Error).message);
    }
  };

  const campoNum = (m: Material, k: 'estoque' | 'estoque_minimo', rotulo: string) => (
    <label className="gestao-num">
      <span className="oculto">
        {rotulo} de {m.nome}
      </span>
      <input
        key={`${m.id}-${k}-${m[k]}`}
        inputMode="decimal"
        defaultValue={qtd(m[k])}
        onBlur={(e) => {
          const v = lerQtd(e.target.value);
          if (v === null) setErro(`${rotulo} inválido em ${m.nome}.`);
          else if (v !== m[k]) void salvar(m, { [k]: v });
        }}
      />
    </label>
  );

  return (
    <div className="gestao">
      <p className="muted pequeno">
        Custo por unidade de uso (ex.: grama de resina, tubete de anestésico). O estoque baixa quando você atualiza a quantidade ou soma numa compra.
      </p>
      {!pode && <p className="aviso pequeno">{AVISO_SEM_PERMISSAO}</p>}
      <Erro texto={erro} />
      <fieldset className="sem-moldura" disabled={!pode}>
      {lista && lista.length > 0 && (
        <div className="gestao-tabela-rolagem">
          <table className="gestao-tabela">
            <thead>
              <tr>
                <th>Material</th>
                <th className="num">Custo / un.</th>
                <th className="num">Estoque</th>
                <th className="num">Mínimo</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {lista.map((m) => (
                <tr key={m.id} className={`${m.ativo ? '' : 'inativo'} ${m.estoque < m.estoque_minimo ? 'gestao-abaixo' : ''}`}>
                  <td>
                    {m.nome} <small className="muted">({m.unidade})</small>
                    {salvo === m.id && (
                      <span className="ok pequeno" aria-live="polite">
                        {' '}
                        Salvo
                      </span>
                    )}
                  </td>
                  <td className="num">
                    <label className="gestao-num">
                      <span className="oculto">Custo de {m.nome}</span>
                      <input
                        key={`${m.id}-c-${m.custo}`}
                        inputMode="decimal"
                        defaultValue={paraCampo(m.custo)}
                        onBlur={(e) => {
                          const v = lerReais(e.target.value || '0');
                          if (v === null) setErro(`Custo inválido em ${m.nome}.`);
                          else if (v !== m.custo) void salvar(m, { custo: v });
                        }}
                      />
                    </label>
                  </td>
                  <td className="num">{campoNum(m, 'estoque', 'Estoque')}</td>
                  <td className="num">{campoNum(m, 'estoque_minimo', 'Mínimo')}</td>
                  <td className="gestao-acoes">
                    <button type="button" className="link pequeno" onClick={() => setComprando(m)}>
                      Comprei
                    </button>
                    <button type="button" className="link pequeno" onClick={() => void salvar(m, { ativo: !m.ativo })}>
                      {m.ativo ? 'Ocultar' : 'Usar de novo'}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <form className="gestao-form" onSubmit={criar}>
        <label className="campo gestao-form-largo">
          <span>Novo material</span>
          <input required minLength={2} maxLength={120} value={novo.nome} placeholder="Ex.: Resina A2" onChange={(e) => setNovo({ ...novo, nome: e.target.value })} />
        </label>
        <label className="campo">
          <span>Unidade</span>
          <input maxLength={20} value={novo.unidade} placeholder="un, g, ml, tubete" onChange={(e) => setNovo({ ...novo, unidade: e.target.value })} />
        </label>
        <label className="campo">
          <span>Custo / un. (R$)</span>
          <input inputMode="decimal" value={novo.custo} placeholder="0,00" onChange={(e) => setNovo({ ...novo, custo: e.target.value })} />
        </label>
        <label className="campo">
          <span>Estoque</span>
          <input inputMode="decimal" value={novo.estoque} placeholder="0" onChange={(e) => setNovo({ ...novo, estoque: e.target.value })} />
        </label>
        <label className="campo">
          <span>Mínimo</span>
          <input inputMode="decimal" value={novo.minimo} placeholder="0" onChange={(e) => setNovo({ ...novo, minimo: e.target.value })} />
        </label>
        <button type="submit" className="botao secundario">
          Adicionar
        </button>
      </form>

      {lista && lista.length > 0 && <FichaTecnica materiais={lista.filter((m) => m.ativo)} />}
      </fieldset>

      {comprando && (
        <Comprar
          material={comprando}
          onFechar={() => setComprando(null)}
          onFeito={() => {
            setComprando(null);
            void carregar();
          }}
        />
      )}
    </div>
  );
}

function Comprar({ material, onFechar, onFeito }: { material: Material; onFechar: () => void; onFeito: () => void }) {
  const [quantidade, setQuantidade] = useState('');
  const [valor, setValor] = useState('');
  const [data, setData] = useState(isoDia(new Date()));
  const [lancar, setLancar] = useState(true);
  const [erro, setErro] = useState('');
  const enviar = async (e: FormEvent) => {
    e.preventDefault();
    const q = lerQtd(quantidade);
    const v = lerReais(valor || '0');
    if (!q) return setErro('Informe a quantidade comprada.');
    if (v === null) return setErro('Valor inválido.');
    try {
      await api(`/materiais/${material.id}/compra`, { method: 'POST', body: { quantidade: q, valor_total: v, data, lancar_despesa: lancar } });
      onFeito();
    } catch (err) {
      setErro((err as Error).message);
    }
  };
  return (
    <div className="painel-fundo" onClick={onFechar}>
      <form className="painel" role="dialog" aria-label="Registrar compra" onSubmit={enviar} onClick={(e) => e.stopPropagation()}>
        <header className="painel-topo">
          <div>
            <h2>Comprei {material.nome}</h2>
            <p className="muted">
              Em estoque: {qtd(material.estoque)} {material.unidade}
            </p>
          </div>
          <button type="button" className="fechar" aria-label="Fechar" onClick={onFechar}>
            ×
          </button>
        </header>
        <label className="campo">
          <span>Quantidade ({material.unidade})</span>
          <input autoFocus required inputMode="decimal" value={quantidade} onChange={(e) => setQuantidade(e.target.value)} />
        </label>
        <label className="campo">
          <span>Valor pago no total (R$)</span>
          <input inputMode="decimal" value={valor} placeholder="0,00" onChange={(e) => setValor(e.target.value)} />
        </label>
        <label className="campo">
          <span>Data</span>
          <input type="date" required max={isoDia(new Date())} value={data} onChange={(e) => setData(e.target.value)} />
        </label>
        <label className="gestao-check">
          <input type="checkbox" checked={lancar} onChange={(e) => setLancar(e.target.checked)} />
          Lançar como despesa de material
        </label>
        <p className="muted pequeno">Com o valor pago, o custo por unidade passa a ser o desta compra.</p>
        <Erro texto={erro} />
        <button type="submit" className="botao">
          Somar ao estoque
        </button>
      </form>
    </div>
  );
}

function FichaTecnica({ materiais }: { materiais: Material[] }) {
  const [procs, setProcs] = useState<Procedimento[]>([]);
  const [procId, setProcId] = useState<number | null>(null);
  const [linhas, setLinhas] = useState<{ material_id: number; quantidade: string }[]>([]);
  const [erro, setErro] = useState('');
  const [ok, setOk] = useState(false);

  useEffect(() => {
    api<Procedimento[]>('/procedimentos')
      .then((l) => {
        const ativos = l.filter((p) => p.ativo);
        setProcs(ativos);
        setProcId((atual) => atual ?? ativos[0]?.id ?? null);
      })
      .catch((e: Error) => setErro(e.message));
  }, []);
  useEffect(() => {
    if (!procId) return;
    setOk(false);
    api<FichaItem[]>(`/procedimentos/${procId}/materiais`)
      .then((l) => setLinhas(l.map((i) => ({ material_id: i.material_id, quantidade: qtd(i.quantidade) }))))
      .catch((e: Error) => setErro(e.message));
  }, [procId]);

  const custo = linhas.reduce((s, l) => s + (materiais.find((m) => m.id === l.material_id)?.custo ?? 0) * (lerQtd(l.quantidade) ?? 0), 0);
  const livres = materiais.filter((m) => !linhas.some((l) => l.material_id === m.id));

  const salvar = async () => {
    const itens = linhas.map((l) => ({ material_id: l.material_id, quantidade: lerQtd(l.quantidade) ?? 0 }));
    if (itens.some((i) => i.quantidade <= 0)) return setErro('Quantidade precisa ser maior que zero.');
    try {
      await api(`/procedimentos/${procId}/materiais`, { method: 'PUT', body: itens });
      setErro('');
      setOk(true);
    } catch (e) {
      setErro((e as Error).message);
    }
  };

  return (
    <section className="gestao-ficha">
      <h3 className="secao">Quanto cada procedimento gasta</h3>
      <label className="campo">
        <span>Procedimento</span>
        <select value={procId ?? ''} onChange={(e) => setProcId(Number(e.target.value))}>
          {procs.map((p) => (
            <option key={p.id} value={p.id}>
              {p.nome}
            </option>
          ))}
        </select>
      </label>
      <ul className="gestao-lista">
        {linhas.map((l, i) => {
          const m = materiais.find((x) => x.id === l.material_id);
          return (
            <li key={l.material_id}>
              <span className="conta-quem">
                <strong>{m?.nome ?? 'Material oculto'}</strong>
              </span>
              <label className="gestao-num">
                <span className="oculto">Quantidade de {m?.nome}</span>
                <input inputMode="decimal" value={l.quantidade} onChange={(e) => setLinhas(linhas.map((x, k) => (k === i ? { ...x, quantidade: e.target.value } : x)))} />
              </label>
              <span className="muted pequeno">{m?.unidade}</span>
              <button type="button" className="link pequeno" onClick={() => setLinhas(linhas.filter((_, k) => k !== i))}>
                Tirar
              </button>
            </li>
          );
        })}
      </ul>
      {livres.length > 0 && (
        <label className="campo">
          <span>Adicionar material</span>
          <select
            value=""
            onChange={(e) => {
              if (e.target.value) setLinhas([...linhas, { material_id: Number(e.target.value), quantidade: '1' }]);
            }}
          >
            <option value="">Escolha…</option>
            {livres.map((m) => (
              <option key={m.id} value={m.id}>
                {m.nome} ({m.unidade})
              </option>
            ))}
          </select>
        </label>
      )}
      <p className="gestao-total">
        Material por atendimento <strong className="num">{reais(Math.round(custo))}</strong>
      </p>
      <Erro texto={erro} />
      <button type="button" className="botao secundario" disabled={!procId} onClick={() => void salvar()}>
        Salvar materiais do procedimento
      </button>
      {ok && (
        <span className="ok pequeno" aria-live="polite">
          {' '}
          Salvo
        </span>
      )}
    </section>
  );
}
