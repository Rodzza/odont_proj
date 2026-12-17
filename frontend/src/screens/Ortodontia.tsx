import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { api } from '../lib/api';
import { lerReais, reais } from '../lib/dinheiro';
import { isoDia } from '../lib/formato';

/** Aba de Ortodontia (módulo pago). Só aparece se a clínica tiver o módulo "orto" ligado. */

type Aparelho = 'fixo_metalico' | 'fixo_estetico' | 'autoligado' | 'alinhador' | 'movel';
type StatusOrto = 'planejado' | 'ativo' | 'contencao' | 'concluido' | 'abandonado';

interface Manutencao {
  id: number;
  data: string;
  fio_superior: string | null;
  fio_inferior: string | null;
  elasticos: string | null;
  procedimentos: string | null;
  braquetes_soltos: string | null;
  higiene: 'boa' | 'regular' | 'ruim' | null;
  proximo_retorno: string | null;
  observacao: string | null;
  retifica_id: number | null;
  retificada_por: number | null;
  autor: string;
}

interface Tratamento {
  id: number;
  classe_angle: string | null;
  queixa: string | null;
  diagnostico: string | null;
  plano: string | null;
  aparelho: Aparelho;
  arcadas: 'superior' | 'inferior' | 'ambas';
  instalado_em: string | null;
  previsao_meses: number | null;
  status: StatusOrto;
  removido_em: string | null;
  contencao: string | null;
  mensalidade: number;
  dia_vencimento: number | null;
  dentista: string;
  meses_em_tratamento: number | null;
  ultima_manutencao: string | null;
  proximo_retorno: string | null;
  atrasado: boolean;
  manutencoes: Manutencao[];
}

const APARELHOS: Record<Aparelho, string> = {
  fixo_metalico: 'Fixo metálico',
  fixo_estetico: 'Fixo estético',
  autoligado: 'Autoligado',
  alinhador: 'Alinhador',
  movel: 'Móvel',
};
const STATUS: Record<StatusOrto, string> = {
  planejado: 'Planejado',
  ativo: 'Em tratamento',
  contencao: 'Contenção',
  concluido: 'Concluído',
  abandonado: 'Abandonado',
};
const data = (iso: string | null) => (iso ? new Date(`${iso}T12:00`).toLocaleDateString('pt-BR') : '—');
const nulo = (s: string) => s.trim() || null;

export function Ortodontia({ pacienteId }: { pacienteId: number }) {
  const [itens, setItens] = useState<Tratamento[] | null>(null);
  const [novo, setNovo] = useState(false);
  const [erro, setErro] = useState('');

  const carregar = useCallback(() => {
    api<Tratamento[]>(`/pacientes/${pacienteId}/orto`).then(setItens).catch((e: Error) => setErro(e.message));
  }, [pacienteId]);
  useEffect(carregar, [carregar]);

  if (erro) return <p className="erro" role="alert">{erro}</p>;
  if (!itens) return <p className="muted">Carregando…</p>;

  return (
    <div className="ortodontia">
      {novo ? (
        <NovoTratamento pacienteId={pacienteId} onCancelar={() => setNovo(false)} onSalvo={() => { setNovo(false); carregar(); }} />
      ) : (
        <button type="button" className="botao" onClick={() => setNovo(true)}>Novo tratamento ortodôntico</button>
      )}
      {itens.length === 0 && !novo && <p className="muted">Nenhum tratamento ortodôntico registrado.</p>}
      {itens.map((t) => (
        <CartaoTratamento key={t.id} t={t} onMudou={carregar} />
      ))}
    </div>
  );
}

function NovoTratamento({ pacienteId, onCancelar, onSalvo }: { pacienteId: number; onCancelar: () => void; onSalvo: () => void }) {
  const [aparelho, setAparelho] = useState<Aparelho>('fixo_metalico');
  const [classe, setClasse] = useState('');
  const [queixa, setQueixa] = useState('');
  const [diagnostico, setDiagnostico] = useState('');
  const [previsao, setPrevisao] = useState('');
  const [mensalidade, setMensalidade] = useState('');
  const [dia, setDia] = useState('');
  const [erro, setErro] = useState('');

  const salvar = async (e: FormEvent) => {
    e.preventDefault();
    setErro('');
    const valor = mensalidade.trim() ? lerReais(mensalidade) : 0;
    if (valor === null) {
      setErro('Mensalidade inválida. Use o formato 180,00.');
      return;
    }
    try {
      await api(`/pacientes/${pacienteId}/orto`, {
        method: 'POST',
        body: {
          aparelho,
          classe_angle: classe || null,
          queixa: nulo(queixa),
          diagnostico: nulo(diagnostico),
          previsao_meses: previsao ? Number(previsao) : null,
          mensalidade: valor,
          dia_vencimento: dia ? Number(dia) : null,
        },
      });
      onSalvo();
    } catch (err) {
      setErro((err as Error).message);
    }
  };

  return (
    <form className="evo-form" onSubmit={salvar}>
      <div className="campo">
        <span>Aparelho</span>
        <div className="chips">
          {(Object.keys(APARELHOS) as Aparelho[]).map((a) => (
            <button key={a} type="button" className="chip" aria-pressed={aparelho === a} onClick={() => setAparelho(a)}>{APARELHOS[a]}</button>
          ))}
        </div>
      </div>
      <div className="campo">
        <span>Classe de Angle</span>
        <div className="chips">
          {['I', 'II-1', 'II-2', 'III'].map((c) => (
            <button key={c} type="button" className="chip" aria-pressed={classe === c} onClick={() => setClasse(classe === c ? '' : c)}>Classe {c}</button>
          ))}
        </div>
      </div>
      <label className="campo"><span>Queixa principal</span><textarea rows={2} value={queixa} onChange={(e) => setQueixa(e.target.value)} /></label>
      <label className="campo"><span>Diagnóstico</span><textarea rows={3} value={diagnostico} onChange={(e) => setDiagnostico(e.target.value)} placeholder="Apinhamento, mordida cruzada, overjet…" /></label>
      <label className="campo curto"><span>Previsão (meses)</span><input inputMode="numeric" value={previsao} onChange={(e) => setPrevisao(e.target.value.replace(/\D/g, ''))} /></label>
      <label className="campo curto"><span>Mensalidade (R$)</span><input inputMode="decimal" value={mensalidade} onChange={(e) => setMensalidade(e.target.value)} placeholder="180,00" /></label>
      <label className="campo curto"><span>Dia do vencimento</span><input inputMode="numeric" value={dia} onChange={(e) => setDia(e.target.value.replace(/\D/g, ''))} placeholder="10" /></label>
      {erro && <p className="erro" role="alert">{erro}</p>}
      <button type="submit" className="botao">Salvar tratamento</button>{' '}
      <button type="button" className="botao secundario" onClick={onCancelar}>Cancelar</button>
    </form>
  );
}

function CartaoTratamento({ t, onMudou }: { t: Tratamento; onMudou: () => void }) {
  const [registrando, setRegistrando] = useState(false);
  const [corrigindo, setCorrigindo] = useState<Manutencao | null>(null);

  return (
    <section className="cartao-orto">
      <h3>
        {APARELHOS[t.aparelho]} · {STATUS[t.status]}
        {t.classe_angle && <span className="muted"> · Classe {t.classe_angle}</span>}
      </h3>
      {t.atrasado && <div className="aviso">Paciente passou do retorno previsto ({data(t.proximo_retorno)}) sem nova manutenção.</div>}
      <p className="muted pequeno">
        Instalado em {data(t.instalado_em)}
        {t.meses_em_tratamento !== null && ` · ${t.meses_em_tratamento} de ${t.previsao_meses ?? '?'} meses`}
        {' · '}Próximo retorno: {data(t.proximo_retorno)}
        {t.mensalidade > 0 && ` · Mensalidade ${reais(t.mensalidade)}${t.dia_vencimento ? ` (dia ${t.dia_vencimento})` : ''}`}
        {' · '}{t.dentista}
      </p>
      {t.diagnostico && <p>{t.diagnostico}</p>}

      {registrando || corrigindo ? (
        <NovaManutencao
          key={corrigindo?.id ?? 'nova'}
          tratamentoId={t.id}
          corrige={corrigindo}
          onCancelar={() => { setRegistrando(false); setCorrigindo(null); }}
          onSalvo={() => { setRegistrando(false); setCorrigindo(null); onMudou(); }}
        />
      ) : (
        <button type="button" className="botao secundario" onClick={() => setRegistrando(true)}>Registrar manutenção</button>
      )}

      <ol className="linha-tempo">
        {t.manutencoes.map((m) => (
          <li key={m.id} className={`${m.retificada_por ? 'retificada' : ''} ${m.retifica_id ? 'correcao' : ''}`}>
            <div className="lt-cabeca">
              <time dateTime={m.data}>{data(m.data)}</time>
              <span className="muted">{m.autor}</span>
            </div>
            <p className="lt-texto">
              {[m.fio_superior && `Sup: ${m.fio_superior}`, m.fio_inferior && `Inf: ${m.fio_inferior}`, m.elasticos && `Elásticos: ${m.elasticos}`, m.braquetes_soltos && `Braquetes soltos: ${m.braquetes_soltos}`, m.higiene && `Higiene ${m.higiene}`]
                .filter(Boolean)
                .join(' · ')}
            </p>
            {m.procedimentos && <p className="lt-texto">{m.procedimentos}</p>}
            {m.retifica_id && <p className="lt-etiqueta">Correção de um registro anterior</p>}
            {m.retificada_por ? (
              <p className="lt-etiqueta">Corrigida por um registro posterior</p>
            ) : (
              <button type="button" className="link pequeno" onClick={() => setCorrigindo(m)}>Corrigir este registro</button>
            )}
          </li>
        ))}
      </ol>
    </section>
  );
}

function NovaManutencao({ tratamentoId, corrige, onCancelar, onSalvo }: { tratamentoId: number; corrige: Manutencao | null; onCancelar: () => void; onSalvo: () => void }) {
  const hoje = isoDia(new Date()); // data local (toISOString seria UTC: depois das 21h já seria amanhã)
  const [f, setF] = useState({
    data: corrige?.data ?? hoje,
    fio_superior: corrige?.fio_superior ?? '',
    fio_inferior: corrige?.fio_inferior ?? '',
    elasticos: corrige?.elasticos ?? '',
    braquetes_soltos: corrige?.braquetes_soltos ?? '',
    procedimentos: corrige?.procedimentos ?? '',
    proximo_retorno: corrige?.proximo_retorno ?? '',
    higiene: corrige?.higiene ?? '',
    observacao: corrige?.observacao ?? '',
  });
  const [erro, setErro] = useState('');
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });

  const salvar = async (e: FormEvent) => {
    e.preventDefault();
    setErro('');
    try {
      await api(`/orto/${tratamentoId}/manutencoes`, {
        method: 'POST',
        body: {
          data: f.data,
          fio_superior: nulo(f.fio_superior),
          fio_inferior: nulo(f.fio_inferior),
          elasticos: nulo(f.elasticos),
          braquetes_soltos: nulo(f.braquetes_soltos),
          procedimentos: nulo(f.procedimentos),
          proximo_retorno: f.proximo_retorno || null,
          higiene: f.higiene || null,
          observacao: nulo(f.observacao),
          retifica_id: corrige?.id ?? null,
        },
      });
      onSalvo();
    } catch (err) {
      setErro((err as Error).message);
    }
  };

  return (
    <form className="evo-form" onSubmit={salvar}>
      {corrige && <div className="aviso">Corrigindo o registro de {data(corrige.data)}. O original fica no prontuário, marcado como corrigido.</div>}
      <label className="campo curto"><span>Data</span><input type="date" required value={f.data} onChange={set('data')} /></label>
      <label className="campo curto"><span>Fio superior</span><input value={f.fio_superior} onChange={set('fio_superior')} placeholder="NiTi 0.014" /></label>
      <label className="campo curto"><span>Fio inferior</span><input value={f.fio_inferior} onChange={set('fio_inferior')} /></label>
      <label className="campo"><span>Elásticos</span><input value={f.elasticos} onChange={set('elasticos')} placeholder="Classe II 3/16 médio, 24h" /></label>
      <label className="campo curto"><span>Braquetes soltos (dentes)</span><input value={f.braquetes_soltos} onChange={set('braquetes_soltos')} placeholder="13, 24" /></label>
      <div className="campo">
        <span>Higiene</span>
        <div className="chips">
          {['boa', 'regular', 'ruim'].map((h) => (
            <button key={h} type="button" className="chip" aria-pressed={f.higiene === h} onClick={() => setF({ ...f, higiene: f.higiene === h ? '' : h })}>{h}</button>
          ))}
        </div>
      </div>
      <label className="campo"><span>Procedimentos</span><textarea rows={3} value={f.procedimentos} onChange={set('procedimentos')} placeholder="Ativação, recolagem, IPR…" /></label>
      <label className="campo"><span>Observação</span><textarea rows={2} value={f.observacao} onChange={set('observacao')} /></label>
      <label className="campo curto"><span>Próximo retorno</span><input type="date" value={f.proximo_retorno} onChange={set('proximo_retorno')} /></label>
      {erro && <p className="erro" role="alert">{erro}</p>}
      <button type="submit" className="botao">{corrige ? 'Registrar correção' : 'Registrar manutenção'}</button>{' '}
      <button type="button" className="botao secundario" onClick={onCancelar}>Cancelar</button>
      <p className="muted pequeno">Registros não podem ser editados nem apagados. Se algo estiver errado, registre uma correção.</p>
    </form>
  );
}
