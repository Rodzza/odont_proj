import { useRef, useState, type FormEvent } from 'react';
import { api, type BuscaIA, type StatusIA } from '../lib/api';
import { IADesligada } from '../components/IADesligada';

const SUGESTOES = [
  'Quem tem alergia a algum medicamento?',
  'Pacientes com tratamento de canal pendente',
  'Quem é hipertenso ou diabético?',
  'Quem teve reação à anestesia?',
];

const ORIGEM: Record<string, string> = { anamnese: 'Anamnese', evolucao: 'Evolução', anexo: 'Anexo' };
const origem = (o: string) => ORIGEM[o.split(':')[0]] ?? o;

interface Feita {
  pergunta: string;
  r: BuscaIA;
}

/** Busca por significado entre todos os pacientes (pgvector + Claude). Só o dentista vê. */
export function BuscaPacientes({ status, aoReindexar, aoAbrirPaciente }: { status: StatusIA; aoReindexar?: () => void; aoAbrirPaciente?: (id: number) => void }) {
  const [pergunta, setPergunta] = useState('');
  const [feitas, setFeitas] = useState<Feita[]>([]);
  const [carregando, setCarregando] = useState(false);
  const [erro, setErro] = useState('');
  const [aviso, setAviso] = useState('');
  const [indexando, setIndexando] = useState(false);
  const [verTrechos, setVerTrechos] = useState(false);
  const emCurso = useRef(false); // trava contra clique duplo: cada busca custa uma chamada de IA

  const buscar = async (texto: string) => {
    texto = texto.trim();
    if (texto.length < 3 || emCurso.current) return;
    emCurso.current = true;
    setErro('');
    setPergunta(texto);
    setCarregando(true);
    try {
      const r = await api<BuscaIA>('/ia/busca', { method: 'POST', body: { pergunta: texto } });
      // Resposta incompleta não pode quebrar a tela.
      const seguro: BuscaIA = { resposta: r?.resposta ?? '', sem_informacao: !!r?.sem_informacao, pacientes: r?.pacientes ?? [], trechos: r?.trechos ?? [] };
      setFeitas((f) => [{ pergunta: texto, r: seguro }, ...f.filter((x) => x.pergunta !== texto)].slice(0, 5));
      setVerTrechos(false);
    } catch (err) {
      setErro((err as Error).message);
    }
    emCurso.current = false;
    setCarregando(false);
  };

  const reindexar = async () => {
    setErro('');
    setAviso('');
    setIndexando(true);
    try {
      const { indexados } = await api<{ indexados: number }>('/ia/reindexar', { method: 'POST' });
      if (indexados > 0) {
        setAviso(indexados === 1 ? '1 registro colocado na busca.' : `${indexados} registros colocados na busca.`);
        aoReindexar?.();
      } else {
        setErro('Nada foi colocado na busca agora. Se já há anamneses ou evoluções salvas, tente de novo em alguns minutos.');
      }
    } catch (err) {
      setErro((err as Error).message);
    }
    setIndexando(false);
  };

  if (!status.ativa || !status.busca) return <IADesligada oque="A busca entre pacientes" />;

  const atual = feitas[0];
  const vazia = status.indexados === 0;

  return (
    <div className="ia busca-ia">
      <form
        className="chat-envio"
        onSubmit={(e: FormEvent) => {
          e.preventDefault();
          void buscar(pergunta);
        }}
      >
        <input
          className="busca"
          value={pergunta}
          minLength={3}
          maxLength={500}
          onChange={(e) => setPergunta(e.target.value)}
          placeholder="Ex.: quem teve reação à articaína?"
          aria-label="Pergunta sobre os pacientes"
        />
        <button type="submit" className="botao" disabled={carregando || pergunta.trim().length < 3}>
          {carregando ? 'Buscando…' : 'Buscar'}
        </button>
      </form>

      {!atual && !carregando && (
        <div className="chips" aria-label="Sugestões de pergunta">
          {SUGESTOES.map((s) => (
            <button key={s} type="button" className="chip chip--sugestao" disabled={carregando} onClick={() => void buscar(s)}>
              {s}
            </button>
          ))}
        </div>
      )}

      {vazia && (
        <div className="aviso" role="status">
          <p>
            <b>Ainda não há prontuários na busca.</b>
          </p>
          <p className="pequeno">
            Anamneses, evoluções e leituras de anexo entram sozinhas quando são salvas. Para colocar o que já existia antes, use o botão abaixo (leva alguns segundos).
          </p>
          <button type="button" className="botao secundario" disabled={indexando} onClick={() => void reindexar()}>
            {indexando ? 'Colocando na busca…' : 'Colocar os prontuários na busca'}
          </button>
        </div>
      )}

      {erro && (
        <p className="erro" role="alert">
          {erro}
        </p>
      )}
      {carregando && <p className="muted">Lendo os prontuários…</p>}

      {atual && (
        <section className="ia-cartao" aria-live="polite">
          <p className="muted pequeno">“{atual.pergunta}”</p>
          <p>{atual.r.resposta}</p>
          {atual.r.pacientes.length > 0 && (
            <ul className="busca-ia-pacientes">
              {atual.r.pacientes.map((p) => (
                <li key={p.paciente_id}>
                  <div>
                    <b>{p.nome}</b>
                    <p className="pequeno">{p.motivo}</p>
                  </div>
                  {aoAbrirPaciente && (
                    <button type="button" className="botao secundario" onClick={() => aoAbrirPaciente(p.paciente_id)}>
                      Abrir ficha
                    </button>
                  )}
                </li>
              ))}
            </ul>
          )}
          <p className="muted pequeno">A busca pode não achar todos os casos. Confira no prontuário de cada paciente.</p>
          {atual.r.trechos.length > 0 && (
            <button type="button" className="link" onClick={() => setVerTrechos(!verTrechos)}>
              {verTrechos ? 'Esconder trechos encontrados' : `Ver os ${atual.r.trechos.length} trechos encontrados`}
            </button>
          )}
          {verTrechos &&
            atual.r.trechos.map((t) => (
              <p key={t.id} className="obs pequeno">
                <b>
                  {t.paciente_nome} · {origem(t.origem)} · {Math.round((t.similaridade ?? 0) * 100)}% parecido
                </b>
                {'\n'}
                {t.texto}
              </p>
            ))}
        </section>
      )}

      {feitas.length > 1 && (
        <div className="busca-ia-anteriores">
          <span className="muted pequeno">Buscas anteriores:</span>
          <div className="chips">
            {feitas.slice(1).map((f) => (
              <button
                key={f.pergunta}
                type="button"
                className="chip chip--sugestao"
                onClick={() => {
                  setFeitas((l) => [f, ...l.filter((x) => x !== f)]);
                  setPergunta(f.pergunta);
                  setVerTrechos(false);
                }}
              >
                {f.pergunta}
              </button>
            ))}
          </div>
        </div>
      )}

      {!vazia && (
        <p className="muted pequeno">
          {status.indexados != null && `${status.indexados} registros na busca. `}Anamneses, evoluções e leituras de anexo entram quando são salvas.{' '}
          <button type="button" className="link" disabled={indexando} onClick={() => void reindexar()}>
            {indexando ? 'Atualizando…' : 'Atualizar a busca'}
          </button>{' '}
          {aviso}
        </p>
      )}
      {vazia && aviso && <p className="muted pequeno">{aviso}</p>}
    </div>
  );
}
