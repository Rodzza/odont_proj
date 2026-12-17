import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { api } from '../lib/api';
import { type Assinatura } from '../lib/assinatura';
import { cpf } from '../lib/formato';
import { usePaciente } from '../lib/usePaciente';
import { AssinaturaRegistrada } from '../components/AssinaturaRegistrada';
import { ColherAssinatura } from '../components/ColherAssinatura';
import { Impressao } from '../components/Impressao';

export interface Entrada {
  id: number;
  texto: string;
  dentes: number[];
  retifica_id: number | null;
  retificada_por: number | null;
  autor: string;
  criado_em: string;
  assinatura: Assinatura | null;
}

const quando = (iso: string) => new Date(iso).toLocaleString('pt-BR', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });

/** O que o paciente lê antes de assinar uma anotação. */
export function ResumoEvolucao({ e }: { e: Pick<Entrada, 'texto' | 'dentes' | 'autor' | 'criado_em'> }) {
  return (
    <div className="assinar-resumo">
      <p className="muted pequeno">
        {quando(e.criado_em)} · {e.autor}
        {e.dentes.length > 0 && ` · Dentes ${e.dentes.join(', ')}`}
      </p>
      <p className="lt-texto">{e.texto}</p>
    </div>
  );
}

export function Evolucao({ pacienteId }: { pacienteId: number }) {
  const paciente = usePaciente(pacienteId);
  const [itens, setItens] = useState<Entrada[] | null>(null);
  const [texto, setTexto] = useState('');
  const [dentes, setDentes] = useState('');
  const [retificando, setRetificando] = useState<Entrada | null>(null);
  const [pedirAssinatura, setPedirAssinatura] = useState(true);
  const [assinando, setAssinando] = useState<Entrada | null>(null);
  const [imprimir, setImprimir] = useState<Entrada[] | null>(null);
  const [erro, setErro] = useState('');
  const [salvando, setSalvando] = useState(false);

  const carregar = useCallback(() => {
    api<Entrada[]>(`/pacientes/${pacienteId}/evolucoes`).then(setItens).catch((e: Error) => setErro(e.message));
  }, [pacienteId]);
  useEffect(carregar, [carregar]);
  const fecharImpressao = useCallback(() => setImprimir(null), []);

  const salvar = async (e: FormEvent) => {
    e.preventDefault();
    setErro('');
    setSalvando(true);
    const nums = dentes.split(/[\s,;]+/).filter(Boolean).map(Number);
    try {
      const nova = await api<Entrada>(`/pacientes/${pacienteId}/evolucoes`, { method: 'POST', body: { texto, dentes: nums, retifica_id: retificando?.id ?? null } });
      setTexto('');
      setDentes('');
      setRetificando(null);
      if (pedirAssinatura) setAssinando(nova);
      carregar();
    } catch (err) {
      setErro((err as Error).message);
    }
    setSalvando(false);
  };

  const pendentes = itens?.filter((e) => !e.assinatura && !e.retificada_por).length ?? 0;

  return (
    <div className="evolucao">
      <form className="evo-form" onSubmit={salvar}>
        {retificando && (
          <div className="aviso">
            Retificando a anotação de {quando(retificando.criado_em)}. A original continua no prontuário, marcada como retificada.{' '}
            <button type="button" className="link" onClick={() => setRetificando(null)}>
              Cancelar
            </button>
          </div>
        )}
        <label className="campo">
          <span>{retificando ? 'Correção' : 'Nova anotação do atendimento'}</span>
          <textarea rows={4} maxLength={10000} required value={texto} onChange={(e) => setTexto(e.target.value)} placeholder="Procedimento realizado, materiais, orientações…" />
        </label>
        <label className="campo curto">
          <span>Dentes (opcional)</span>
          <input value={dentes} onChange={(e) => setDentes(e.target.value)} placeholder="16, 17" inputMode="numeric" />
        </label>
        <label className="alternar">
          <input type="checkbox" checked={pedirAssinatura} onChange={(e) => setPedirAssinatura(e.target.checked)} />
          Colher a assinatura do paciente logo depois
        </label>
        {erro && (
          <p className="erro" role="alert">
            {erro}
          </p>
        )}
        <button type="submit" className="botao" disabled={salvando || texto.trim().length < 3}>
          {salvando ? 'Registrando…' : retificando ? 'Registrar correção' : 'Registrar no prontuário'}
        </button>
        <p className="muted pequeno">Anotações não podem ser editadas nem apagadas. Se algo estiver errado, registre uma correção.</p>
      </form>

      {itens && itens.length > 0 && (
        <div className="evo-topo">
          <span className="muted pequeno">{pendentes > 0 ? `${pendentes} anotação(ões) sem assinatura do paciente` : 'Todas as anotações estão assinadas'}</span>
          <button type="button" className="botao secundario pequeno-botao" onClick={() => setImprimir(itens)}>
            Imprimir evoluções
          </button>
        </div>
      )}
      {itens && itens.length === 0 && <p className="muted">Nenhuma anotação ainda.</p>}
      <ol className="linha-tempo">
        {itens?.map((e) => (
          <li key={e.id} className={`${e.retificada_por ? 'retificada' : ''} ${e.retifica_id ? 'correcao' : ''}`}>
            <div className="lt-cabeca">
              <time dateTime={e.criado_em}>{quando(e.criado_em)}</time>
              <span className="muted">{e.autor}</span>
              {e.dentes.length > 0 && <span className="lt-dentes">Dentes {e.dentes.join(', ')}</span>}
              {e.assinatura && <span className="selo-assinado">Assinada pelo paciente</span>}
            </div>
            {e.retifica_id && <p className="lt-etiqueta">Correção de uma anotação anterior</p>}
            <p className="lt-texto">{e.texto}</p>
            {e.assinatura && <AssinaturaRegistrada a={e.assinatura} compacta />}
            <div className="lt-acoes">
              {!e.assinatura && !e.retificada_por && (
                <button type="button" className="botao pequeno-botao" onClick={() => setAssinando(e)}>
                  Colher assinatura do paciente
                </button>
              )}
              {e.assinatura && (
                <button type="button" className="link pequeno" onClick={() => setImprimir([e])}>
                  Imprimir esta anotação
                </button>
              )}
              {e.retificada_por ? (
                <p className="lt-etiqueta">Retificada por uma anotação posterior</p>
              ) : (
                <button type="button" className="link pequeno" onClick={() => setRetificando(e)}>
                  Corrigir esta anotação
                </button>
              )}
            </div>
          </li>
        ))}
      </ol>

      {assinando && paciente && (
        <ColherAssinatura
          documento="evolucao"
          caminho={`/evolucoes/${assinando.id}/assinatura`}
          titulo="Assinatura do paciente no procedimento"
          paciente={paciente}
          onFechar={() => setAssinando(null)}
          onAssinado={() => {
            setAssinando(null);
            carregar();
          }}
        >
          <ResumoEvolucao e={assinando} />
        </ColherAssinatura>
      )}

      {imprimir && (
        <Impressao titulo={`Evolução clínica - ${paciente?.nome ?? ''}`} onFechar={fecharImpressao}>
          <section className="folha-paciente">
            <h1>Evolução clínica</h1>
            <p>
              <strong>Paciente:</strong> {paciente?.nome}
              {paciente?.cpf && ` · CPF ${cpf(paciente.cpf)}`}
              {paciente?.nascimento && ` · Nasc. ${new Date(paciente.nascimento + 'T12:00').toLocaleDateString('pt-BR')}`}
            </p>
          </section>
          {imprimir.map((e) => (
            <section key={e.id} className="folha-item">
              <p className="folha-meta">
                {quando(e.criado_em)} · {e.autor}
                {e.dentes.length > 0 && ` · Dentes ${e.dentes.join(', ')}`}
                {e.retifica_id && ' · Correção de anotação anterior'}
                {e.retificada_por && ' · Retificada por anotação posterior'}
              </p>
              <p className="lt-texto">{e.texto}</p>
              {e.assinatura ? <AssinaturaRegistrada a={e.assinatura} /> : <p className="folha-sem-assinatura">Assinatura do paciente: ______________________________</p>}
            </section>
          ))}
        </Impressao>
      )}
    </div>
  );
}
