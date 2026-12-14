import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { api, type Orcamento } from '../lib/api';
import { reais } from '../lib/dinheiro';
import { cpf } from '../lib/formato';
import { situacaoTermo, type ModeloTermo, type Termo } from '../lib/assinatura';
import { usePaciente } from '../lib/usePaciente';
import { AssinaturaRegistrada } from '../components/AssinaturaRegistrada';
import { ColherAssinatura } from '../components/ColherAssinatura';
import { Impressao } from '../components/Impressao';

type Vista = { tipo: 'lista' } | { tipo: 'novo'; substitui?: Termo } | { tipo: 'ver'; id: number } | { tipo: 'modelo' };

const dia = (iso: string) => new Date(iso).toLocaleDateString('pt-BR', { day: '2-digit', month: 'short', year: 'numeric' });

/** Aba "Termos": Termo de Consentimento Livre e Esclarecido (TCLE) do paciente, assinado na tela. */
export function Termos({ pacienteId }: { pacienteId: number }) {
  const [vista, setVista] = useState<Vista>({ tipo: 'lista' });
  if (vista.tipo === 'novo') return <NovoTermo pacienteId={pacienteId} substitui={vista.substitui} onVoltar={() => setVista({ tipo: 'lista' })} onCriado={(t) => setVista({ tipo: 'ver', id: t.id })} />;
  if (vista.tipo === 'ver') return <VerTermo id={vista.id} pacienteId={pacienteId} onVoltar={() => setVista({ tipo: 'lista' })} onNovaVersao={(t) => setVista({ tipo: 'novo', substitui: t })} onAbrir={(id) => setVista({ tipo: 'ver', id })} />;
  if (vista.tipo === 'modelo') return <EditarModelo onVoltar={() => setVista({ tipo: 'lista' })} />;
  return <ListaTermos pacienteId={pacienteId} onNovo={() => setVista({ tipo: 'novo' })} onAbrir={(id) => setVista({ tipo: 'ver', id })} onModelo={() => setVista({ tipo: 'modelo' })} />;
}

function ListaTermos({ pacienteId, onNovo, onAbrir, onModelo }: { pacienteId: number; onNovo: () => void; onAbrir: (id: number) => void; onModelo: () => void }) {
  const [lista, setLista] = useState<Termo[] | null>(null);
  const [erro, setErro] = useState('');
  useEffect(() => {
    api<Termo[]>(`/pacientes/${pacienteId}/termos`).then(setLista).catch((e: Error) => setErro(e.message));
  }, [pacienteId]);

  return (
    <div className="termos">
      <div className="trat-topo">
        <h3 className="secao">Termos de consentimento (TCLE)</h3>
        <button type="button" className="link pequeno" onClick={onModelo}>
          Modelo do consultório
        </button>
      </div>
      {erro && (
        <p className="erro" role="alert">
          {erro}
        </p>
      )}
      {lista?.length === 0 && (
        <p className="muted">Nenhum termo ainda. Gere o TCLE a partir do plano de tratamento: os dados do paciente e os procedimentos já vêm preenchidos.</p>
      )}
      <ul className="termos-lista">
        {lista?.map((t) => {
          const s = situacaoTermo(t);
          return (
            <li key={t.id}>
              <button type="button" onClick={() => onAbrir(t.id)}>
                <span className="termo-info">
                  <strong>{t.titulo}</strong>
                  <span className="muted pequeno">
                    Versão {t.versao} · {dia(t.criado_em)} · {t.autor}
                  </span>
                </span>
                <span className={`selo-termo selo-termo--${s.tipo}`}>{s.rotulo}</span>
              </button>
            </li>
          );
        })}
      </ul>
      <button type="button" className="botao largo" onClick={onNovo}>
        Gerar termo de consentimento
      </button>
    </div>
  );
}

function NovoTermo({ pacienteId, substitui, onVoltar, onCriado }: { pacienteId: number; substitui?: Termo; onVoltar: () => void; onCriado: (t: Termo) => void }) {
  const [orcamentos, setOrcamentos] = useState<Orcamento[]>([]);
  const [orcamentoId, setOrcamentoId] = useState<number | null>(substitui?.orcamento_id ?? null);
  const [titulo, setTitulo] = useState(substitui?.titulo ?? '');
  const [texto, setTexto] = useState(substitui?.texto ?? '');
  const [carregando, setCarregando] = useState(!substitui);
  const [erro, setErro] = useState('');
  const [salvando, setSalvando] = useState(false);

  useEffect(() => {
    api<Orcamento[]>(`/pacientes/${pacienteId}/orcamentos`)
      .then((l) => setOrcamentos(l.filter((o) => o.status === 'aprovado' || o.status === 'aberto')))
      .catch(() => undefined);
  }, [pacienteId]);

  const preencher = useCallback(
    (orc: number | null) => {
      setCarregando(true);
      api<{ titulo: string; texto: string; orcamento_id: number | null }>(`/pacientes/${pacienteId}/termos/previa${orc ? `?orcamento_id=${orc}` : ''}`)
        .then((p) => {
          setTitulo(p.titulo);
          setTexto(p.texto);
          setOrcamentoId(p.orcamento_id);
        })
        .catch((e: Error) => setErro(e.message))
        .finally(() => setCarregando(false));
    },
    [pacienteId],
  );
  useEffect(() => {
    if (!substitui) preencher(null);
  }, [substitui, preencher]);

  const gerar = async (e: FormEvent) => {
    e.preventDefault();
    setErro('');
    setSalvando(true);
    try {
      onCriado(await api<Termo>(`/pacientes/${pacienteId}/termos`, { method: 'POST', body: { titulo, texto, orcamento_id: orcamentoId, substitui_id: substitui?.id ?? null } }));
    } catch (err) {
      setErro((err as Error).message);
      setSalvando(false);
    }
  };

  return (
    <form className="termo-form" onSubmit={gerar}>
      <button type="button" className="link voltar" onClick={onVoltar}>
        ← Termos
      </button>
      <h3 className="secao">{substitui ? `Nova versão do termo (versão ${substitui.versao + 1})` : 'Novo termo de consentimento'}</h3>
      {substitui && (
        <p className="aviso">A versão {substitui.versao} continua no prontuário, marcada como substituída. Ajuste o texto e colha a assinatura nesta nova versão.</p>
      )}
      <label className="campo">
        <span>Plano de tratamento</span>
        <select
          value={orcamentoId ?? ''}
          onChange={(e) => {
            const v = e.target.value ? Number(e.target.value) : null;
            setOrcamentoId(v);
            if (!substitui) preencher(v);
          }}
        >
          <option value="">Sem orçamento (preencher à mão)</option>
          {orcamentos.map((o) => (
            <option key={o.id} value={o.id}>
              Orçamento de {dia(o.criado_em)} · {o.status === 'aprovado' ? 'aprovado' : 'em aberto'} · {reais(o.total)} · {o.itens.map((i) => i.descricao).join(', ').slice(0, 60)}
            </option>
          ))}
        </select>
      </label>
      {substitui && (
        <button type="button" className="link pequeno" onClick={() => preencher(orcamentoId)}>
          Recarregar o texto do modelo com este orçamento
        </button>
      )}
      <label className="campo">
        <span>Título</span>
        <input required minLength={3} maxLength={160} value={titulo} onChange={(e) => setTitulo(e.target.value)} />
      </label>
      <label className="campo">
        <span>Texto do termo (revise antes de gerar)</span>
        <textarea className="termo-texto" rows={18} required minLength={20} maxLength={30000} value={texto} onChange={(e) => setTexto(e.target.value)} disabled={carregando} />
      </label>
      {texto.includes('____') && <p className="aviso pequeno">Há campos em branco (____). Complete aqui ou preencha à mão depois de imprimir.</p>}
      {erro && (
        <p className="erro" role="alert">
          {erro}
        </p>
      )}
      <button type="submit" className="botao largo" disabled={salvando || carregando || texto.trim().length < 20 || titulo.trim().length < 3}>
        {salvando ? 'Gerando…' : 'Gerar termo'}
      </button>
      <p className="muted pequeno">Depois de gerado, o texto não pode mais ser alterado. Se precisar mudar, gere uma nova versão.</p>
    </form>
  );
}

function DocumentoTermo({ t, paciente }: { t: Termo; paciente: ReturnType<typeof usePaciente> }) {
  return (
    <div className="termo-doc">
      <h1>{t.titulo}</h1>
      <p className="muted pequeno">
        Versão {t.versao} · gerado em {new Date(t.criado_em).toLocaleString('pt-BR')} por {t.autor}
        {paciente?.cpf ? ` · Paciente ${paciente.nome}, CPF ${cpf(paciente.cpf)}` : paciente ? ` · Paciente ${paciente.nome}` : ''}
      </p>
      <div className="termo-corpo">{t.texto}</div>
    </div>
  );
}

function VerTermo({ id, pacienteId, onVoltar, onNovaVersao, onAbrir }: { id: number; pacienteId: number; onVoltar: () => void; onNovaVersao: (t: Termo) => void; onAbrir: (id: number) => void }) {
  const paciente = usePaciente(pacienteId);
  const [t, setT] = useState<Termo | null>(null);
  const [erro, setErro] = useState('');
  const [assinando, setAssinando] = useState(false);
  const [imprimindo, setImprimindo] = useState(false);
  const carregar = useCallback(() => {
    api<Termo>(`/termos/${id}`).then(setT).catch((e: Error) => setErro(e.message));
  }, [id]);
  useEffect(carregar, [carregar]);
  const fecharImpressao = useCallback(() => setImprimindo(false), []);

  if (!t)
    return erro ? (
      <p className="erro" role="alert">
        {erro}
      </p>
    ) : (
      <p className="muted">Carregando…</p>
    );

  return (
    <div className="termo-ver">
      <button type="button" className="link voltar" onClick={onVoltar}>
        ← Termos
      </button>
      {t.substituido_por && (
        <p className="aviso">
          Esta versão foi substituída.{' '}
          <button type="button" className="link" onClick={() => onAbrir(t.substituido_por!)}>
            Abrir a versão atual
          </button>
        </p>
      )}
      <DocumentoTermo t={t} paciente={paciente} />

      <section className="termo-assinatura">
        <h3 className="secao">Assinatura</h3>
        {t.assinatura ? (
          <AssinaturaRegistrada a={t.assinatura} />
        ) : t.substituido_por ? (
          <p className="muted">Não assinado.</p>
        ) : (
          <button type="button" className="botao" onClick={() => setAssinando(true)}>
            Colher assinatura do paciente
          </button>
        )}
      </section>

      <div className="ficha-acoes">
        <button type="button" className="botao secundario" onClick={() => setImprimindo(true)}>
          Imprimir ou salvar PDF
        </button>
        {!t.substituido_por && (
          <button type="button" className="link" onClick={() => onNovaVersao(t)}>
            Gerar nova versão
          </button>
        )}
      </div>

      {assinando && paciente && (
        <ColherAssinatura
          documento="termo"
          caminho={`/termos/${t.id}/assinatura`}
          titulo="Assinatura do termo de consentimento"
          paciente={paciente}
          onFechar={() => setAssinando(false)}
          onAssinado={() => {
            setAssinando(false);
            carregar();
          }}
        >
          <DocumentoTermo t={t} paciente={paciente} />
        </ColherAssinatura>
      )}

      {imprimindo && (
        <Impressao titulo={`${t.titulo} - ${paciente?.nome ?? ''}`} onFechar={fecharImpressao}>
          <DocumentoTermo t={t} paciente={paciente} />
          <div className="folha-assinaturas">
            <div>
              {t.assinatura ? <AssinaturaRegistrada a={t.assinatura} /> : <p className="folha-linha">Paciente ou responsável</p>}
            </div>
            <div>
              <p className="folha-linha">
                {t.autor}
                {t.autor_cro ? ` · ${t.autor_cro}` : ''}
                <br />
                Cirurgião(ã)-dentista
              </p>
            </div>
          </div>
        </Impressao>
      )}
    </div>
  );
}

function EditarModelo({ onVoltar }: { onVoltar: () => void }) {
  const [m, setM] = useState<ModeloTermo | null>(null);
  const [titulo, setTitulo] = useState('');
  const [texto, setTexto] = useState('');
  const [erro, setErro] = useState('');
  const [salvo, setSalvo] = useState(false);
  const textoRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    api<ModeloTermo>('/termos/modelo')
      .then((x) => {
        setM(x);
        setTitulo(x.titulo);
        setTexto(x.texto);
      })
      .catch((e: Error) => setErro(e.message));
  }, []);

  const inserir = (campo: string) => {
    const el = textoRef.current;
    const marca = `{{${campo}}}`;
    if (!el) return setTexto((t) => t + marca);
    const ini = el.selectionStart ?? texto.length;
    const fim = el.selectionEnd ?? texto.length;
    setTexto(texto.slice(0, ini) + marca + texto.slice(fim));
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(ini + marca.length, ini + marca.length);
    });
  };

  const salvar = async (e: FormEvent) => {
    e.preventDefault();
    setErro('');
    setSalvo(false);
    try {
      setM(await api<ModeloTermo>('/termos/modelo', { method: 'PUT', body: { titulo, texto } }));
      setSalvo(true);
    } catch (err) {
      setErro((err as Error).message);
    }
  };

  return (
    <form className="termo-form" onSubmit={salvar}>
      <button type="button" className="link voltar" onClick={onVoltar}>
        ← Termos
      </button>
      <h3 className="secao">Modelo de TCLE do consultório</h3>
      <p className="muted pequeno">
        Vale para os próximos termos de todos os pacientes; os já gerados não mudam. {m?.padrao ? 'Hoje está o modelo padrão do DentFlow.' : ''} Recomendamos revisar o
        texto com seu advogado ou com o conselho regional.
      </p>
      {m && (
        <div className="campos-termo" aria-label="Campos preenchidos automaticamente">
          <span className="muted pequeno">Toque para inserir no texto:</span>
          {Object.entries(m.campos).map(([k, desc]) => (
            <button key={k} type="button" className="chip" title={desc} onClick={() => inserir(k)}>
              {`{{${k}}}`}
            </button>
          ))}
        </div>
      )}
      <label className="campo">
        <span>Título</span>
        <input required minLength={3} maxLength={160} value={titulo} onChange={(e) => setTitulo(e.target.value)} />
      </label>
      <label className="campo">
        <span>Texto</span>
        <textarea ref={textoRef} className="termo-texto" rows={20} required minLength={20} maxLength={30000} value={texto} onChange={(e) => setTexto(e.target.value)} />
      </label>
      {erro && (
        <p className="erro" role="alert">
          {erro}
        </p>
      )}
      {salvo && <p className="aviso">Modelo salvo.</p>}
      <div className="ficha-acoes">
        <button type="submit" className="botao" disabled={!m}>
          Salvar modelo
        </button>
        {m && (
          <button
            type="button"
            className="link"
            onClick={() => {
              setTitulo(m.titulo_padrao);
              setTexto(m.texto_padrao);
            }}
          >
            Voltar ao texto padrão
          </button>
        )}
      </div>
    </form>
  );
}
