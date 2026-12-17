import { useEffect, useRef, useState, type FormEvent } from 'react';
import { api, historicoParaIA, type MensagemIA, type StatusIA } from '../lib/api';
import { IADesligada } from '../components/IADesligada';
import { BuscaPacientes } from './BuscaPacientes';

/** Status vazio: usado quando o servidor não responde (a tela abre com aviso, nunca em branco). */
const SEM_STATUS: StatusIA = { ativa: false, busca: false, indexados: null };

/**
 * Menu "Assistente": secretária (agenda) e busca entre pacientes (esta só para o dentista: lê prontuário).
 * As duas abas ficam montadas (só uma aparece): trocar de aba não apaga a conversa nem o resultado.
 */
export function Assistente({ secretaria = false, aoAbrirPaciente }: { secretaria?: boolean; aoAbrirPaciente?: (id: number) => void }) {
  const [aba, setAba] = useState<'secretaria' | 'busca'>('secretaria');
  const [status, setStatus] = useState<StatusIA | null>(null);
  const carregarStatus = () => {
    api<StatusIA>('/ia/status')
      .then((s) => setStatus({ ...SEM_STATUS, ...s }))
      // Falha ao ATUALIZAR mantém o que já estava na tela (não desliga tudo por um tropeço de rede).
      .catch(() => setStatus((s) => s ?? SEM_STATUS));
  };
  useEffect(carregarStatus, []);

  return (
    <div className="assistente">
      <div className="topo">
        <div>
          <h1 className="dia-titulo">Assistente</h1>
          <p className="resumo">
            {aba === 'secretaria'
              ? 'Peça para ver a agenda ou marcar consultas. Nada entra na agenda sem você apertar Confirmar.'
              : 'Pergunte sobre todos os pacientes de uma vez. A IA lê os prontuários e mostra quem tem o que você procura.'}
          </p>
        </div>
      </div>
      <div className="abas" role="tablist" aria-label="Assistente">
        <button type="button" role="tab" id="aba-secretaria" aria-controls="painel-secretaria" className="aba" aria-selected={aba === 'secretaria'} onClick={() => setAba('secretaria')}>
          Secretária
        </button>
        {!secretaria && (
          <button type="button" role="tab" id="aba-busca" aria-controls="painel-busca" className="aba" aria-selected={aba === 'busca'} onClick={() => setAba('busca')}>
            Busca entre pacientes
          </button>
        )}
      </div>
      {status === null && <p className="muted">Carregando…</p>}
      {status && (
        <>
          <div role="tabpanel" id="painel-secretaria" aria-labelledby="aba-secretaria" hidden={aba !== 'secretaria'}>
            <Secretaria ativa={status.ativa} />
          </div>
          {!secretaria && (
            <div role="tabpanel" id="painel-busca" aria-labelledby="aba-busca" hidden={aba !== 'busca'}>
              <BuscaPacientes status={status} aoReindexar={carregarStatus} aoAbrirPaciente={aoAbrirPaciente} />
            </div>
          )}
        </>
      )}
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

const SUGESTOES_SECRETARIA = ['Quais horários livres tem amanhã?', 'Como está a agenda desta semana?', 'Quem está marcado para hoje à tarde?'];

function Secretaria({ ativa }: { ativa: boolean }) {
  const [msgs, setMsgs] = useState<MensagemIA[]>([]);
  const [texto, setTexto] = useState('');
  const [carregando, setCarregando] = useState(false);
  const [erro, setErro] = useState('');
  const [marcadas, setMarcadas] = useState(0);
  const [propostas, setPropostas] = useState<PropostaConsulta[]>([]);
  const [salvando, setSalvando] = useState(false);
  const fimRef = useRef<HTMLDivElement>(null);
  const emCurso = useRef(false); // trava contra clique duplo (o estado só muda no próximo desenho)

  // Chaves: o efeito não pode devolver nada além de uma função. No Chrome novo, scrollIntoView
  // devolve uma Promise; devolvida aqui, o React quebrava a tela inteira ao trocar de aba.
  useEffect(() => {
    if (msgs.length || carregando) fimRef.current?.scrollIntoView?.({ block: 'end' });
  }, [msgs, carregando]);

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

  const mandar = async (mensagem: string) => {
    mensagem = mensagem.trim();
    if (!mensagem || emCurso.current) return;
    emCurso.current = true;
    setErro('');
    setCarregando(true);
    const historico = historicoParaIA(msgs);
    setMsgs((m) => [...m, { papel: 'user', texto: mensagem }]);
    setTexto('');
    try {
      const r = await api<{ resposta: string; propostas: PropostaConsulta[] }>('/ia/secretaria', { method: 'POST', body: { mensagem, historico } });
      setMsgs((m) => [...m, { papel: 'assistant', texto: r.resposta }]);
      if (r.propostas?.length) setPropostas((ps) => [...ps, ...r.propostas]);
    } catch (err) {
      setErro((err as Error).message);
    }
    emCurso.current = false;
    setCarregando(false);
  };
  const enviar = (e: FormEvent) => {
    e.preventDefault();
    void mandar(texto);
  };

  if (!ativa) return <IADesligada oque="A secretária com IA" />;

  return (
    <div className="secretaria">
      {marcadas > 0 && <p className="aviso pequeno">{marcadas === 1 ? '1 consulta marcada' : `${marcadas} consultas marcadas`}. Veja na Agenda.</p>}
      <div className="chat chat--alto" aria-live="polite">
        {msgs.length === 0 && (
          <div className="ia-boas-vindas">
            <p className="muted">Escreva como falaria com a sua secretária. Exemplos:</p>
            <div className="chips">
              {SUGESTOES_SECRETARIA.map((s) => (
                <button key={s} type="button" className="chip chip--sugestao" disabled={carregando} onClick={() => void mandar(s)}>
                  {s}
                </button>
              ))}
            </div>
            <p className="muted pequeno">Para marcar: “Marca a Maria Silva sexta às 14h para limpeza.” Você confere e confirma antes de entrar na agenda.</p>
          </div>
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
      <form className="chat-envio" onSubmit={enviar}>
        <input className="busca" value={texto} maxLength={2000} onChange={(e) => setTexto(e.target.value)} placeholder="Escreva para a secretária" aria-label="Mensagem" />
        <button type="submit" className="botao" disabled={carregando || !texto.trim()}>
          Enviar
        </button>
      </form>
    </div>
  );
}
