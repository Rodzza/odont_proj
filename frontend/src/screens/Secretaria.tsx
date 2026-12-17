import { useEffect, useRef, useState, type FormEvent } from 'react';
import { api, historicoParaIA, type MensagemIA } from '../lib/api';
import { BuscaPacientes } from './BuscaPacientes';

/** Menu "Assistente": secretária (agenda) e busca entre pacientes (esta só para o dentista: lê prontuário). */
export function Assistente({ secretaria = false }: { secretaria?: boolean }) {
  const [aba, setAba] = useState<'secretaria' | 'busca'>('secretaria');
  const [status, setStatus] = useState<{ ativa: boolean; busca: boolean } | null>(null);
  useEffect(() => {
    api<{ ativa: boolean; busca: boolean }>('/ia/status')
      .then(setStatus)
      .catch(() => setStatus({ ativa: false, busca: false }));
  }, []);
  return (
    <div>
      <div className="topo">
        <div>
          <h1 className="dia-titulo">Assistente</h1>
          <p className="resumo">{aba === 'secretaria' ? 'Peça para ver a agenda ou marcar consultas. Nada entra na agenda sem você apertar Confirmar.' : 'Pergunte sobre todos os pacientes de uma vez.'}</p>
        </div>
      </div>
      <div className="abas" role="tablist" aria-label="Assistente">
        <button type="button" role="tab" className="aba" aria-selected={aba === 'secretaria'} onClick={() => setAba('secretaria')}>
          Secretária
        </button>
        {!secretaria && (
          <button type="button" role="tab" className="aba" aria-selected={aba === 'busca'} onClick={() => setAba('busca')}>
            Busca entre pacientes
          </button>
        )}
      </div>
      {status === null && <p className="muted">Carregando…</p>}
      {status && aba === 'secretaria' && <Secretaria ativa={status.ativa} />}
      {status && aba === 'busca' && !secretaria && <BuscaPacientes ativa={status.ativa && status.busca} />}
    </div>
  );
}

/** Consulta preparada pela IA. Só vira consulta quando a pessoa aperta Confirmar (POST /consultas). */
export interface PropostaConsulta {
  paciente_id: number;
  paciente_nome: string;
  inicio: string;
  duracao_min: number;
  procedimento: string | null;
}

function Secretaria({ ativa }: { ativa: boolean }) {
  const [msgs, setMsgs] = useState<MensagemIA[]>([]);
  const [texto, setTexto] = useState('');
  const [carregando, setCarregando] = useState(false);
  const [erro, setErro] = useState('');
  const [marcadas, setMarcadas] = useState(0);
  const [propostas, setPropostas] = useState<PropostaConsulta[]>([]);
  const [salvando, setSalvando] = useState(false);

  const confirmar = async (p: PropostaConsulta) => {
    setErro('');
    setSalvando(true);
    try {
      await api('/consultas', {
        method: 'POST',
        body: { paciente_id: p.paciente_id, inicio: p.inicio, duracao_min: p.duracao_min, procedimento: p.procedimento, observacoes: 'Marcada pela secretária (IA).' },
      });
      setPropostas((ps) => ps.filter((x) => x !== p));
      setMarcadas((n) => n + 1);
    } catch (err) {
      setErro((err as Error).message);
    }
    setSalvando(false);
  };
  const fimRef = useRef<HTMLDivElement>(null);

  useEffect(() => fimRef.current?.scrollIntoView?.({ block: 'end' }), [msgs, carregando]);

  const enviar = async (e: FormEvent) => {
    e.preventDefault();
    const mensagem = texto.trim();
    if (!mensagem) return;
    setErro('');
    setCarregando(true);
    const historico = historicoParaIA(msgs);
    setMsgs((m) => [...m, { papel: 'user', texto: mensagem }]);
    setTexto('');
    try {
      const r = await api<{ resposta: string; propostas: PropostaConsulta[] }>('/ia/secretaria', { method: 'POST', body: { mensagem, historico } });
      setMsgs((m) => [...m, { papel: 'assistant', texto: r.resposta }]);
      if (r.propostas.length) setPropostas((ps) => [...ps, ...r.propostas]);
    } catch (err) {
      setErro((err as Error).message);
    }
    setCarregando(false);
  };

  return (
    <div className="secretaria">
      {marcadas > 0 && <p className="aviso pequeno">{marcadas === 1 ? '1 consulta marcada' : `${marcadas} consultas marcadas`} — veja na Agenda</p>}
      {!ativa && (
        <p className="aviso">
          A IA está desligada. Coloque a <code>ANTHROPIC_API_KEY</code> no <code>.env</code> do servidor.
        </p>
      )}
      <div className="chat chat--alto" aria-live="polite">
        {msgs.length === 0 && (
          <p className="muted">Ex.: “Quais horários livres tem na quinta à tarde?”, “Marca a Maria Silva sexta às 14h para limpeza.”</p>
        )}
        {msgs.map((m, i) => (
          <div key={i} className={`bolha bolha--${m.papel}`}>
            <p>{m.texto}</p>
          </div>
        ))}
        {carregando && <div className="bolha bolha--assistant muted">Olhando a agenda…</div>}
        {propostas.map((p, i) => (
          <div key={i} className="ia-cartao proposta-consulta">
            <p>
              <b>{p.paciente_nome}</b>, {new Date(p.inicio).toLocaleString('pt-BR', { weekday: 'long', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}, {p.duracao_min} min
              {p.procedimento ? ` · ${p.procedimento}` : ''}
            </p>
            <div className="acoes">
              <button type="button" className="botao" disabled={salvando} onClick={() => void confirmar(p)}>
                Confirmar e marcar
              </button>
              <button type="button" className="link" onClick={() => setPropostas((ps) => ps.filter((x) => x !== p))}>
                Descartar
              </button>
            </div>
          </div>
        ))}
        <div ref={fimRef} />
      </div>
      {erro && (
        <p className="erro" role="alert">
          {erro}
        </p>
      )}
      <form className="chat-envio" onSubmit={(e) => void enviar(e)}>
        <input className="busca" value={texto} maxLength={2000} onChange={(e) => setTexto(e.target.value)} placeholder="Escreva para a secretária" aria-label="Mensagem" disabled={!ativa} />
        <button type="submit" className="botao" disabled={carregando || !texto.trim() || !ativa}>
          Enviar
        </button>
      </form>
    </div>
  );
}
