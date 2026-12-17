import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { api, type Consulta, type Paciente } from '../lib/api';
import { diaLongo, hora, isoDia, linkConfirmacao, somaDias } from '../lib/formato';
import {
  ATENDIMENTOS, CADEIRAS, COMO_AGENDA, CONFIG, DETALHE, EVITAR, MAX_EVITAR, OBJETIVOS, PAPEIS, RESULTADO,
  alternarEvitar, anterior, atendeSozinho, comecarTeste, fraseEvitar, frasesResumo, planoPersonalizado, porQue,
  progresso, proxima, registrarVitoria, responder, rotulo, salvarPerfil, tom, vemDeSistema,
  type Etapa, type Membro, type Opcao, type PassoConfig, type Perfil, type Respostas,
} from '../lib/onboarding';
import './onboarding.css';

interface Props {
  perfil: Perfil;
  clinica: string;
  /** Já paga um plano: pula o paywall. */
  pagante: boolean;
  aoTerminar: (p: Perfil) => void;
  aoSair: () => void;
}

/** Onboarding guiado por objetivo: uma pergunta por tela, plano personalizado, teste e configuração rápida. */
export function Onboarding({ perfil: inicial, clinica, pagante, aoTerminar, aoSair }: Props) {
  const [perfil, setPerfil] = useState(inicial);
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState('');
  const titulo = useRef<HTMLHeadingElement>(null);
  const { respostas: r, etapa } = perfil;
  const t = tom(r.papel);

  // Cada tela nova: foco no título (leitor de tela e teclado começam do topo).
  useEffect(() => {
    titulo.current?.focus();
  }, [etapa]);

  /** Salva no perfil da clínica e só então muda de tela. */
  const salvar = async (dados: Parameters<typeof salvarPerfil>[0], acao?: () => Promise<Perfil>) => {
    setSalvando(true);
    setErro('');
    try {
      const novo = acao ? await acao() : await salvarPerfil(dados);
      setPerfil(novo);
      if (novo.etapa === 'fim') aoTerminar(novo);
      return novo;
    } catch (e) {
      setErro((e as Error).message);
      return null;
    } finally {
      setSalvando(false);
    }
  };

  const ir = (para: Etapa, extra: Parameters<typeof salvarPerfil>[0] = {}) => salvar({ ...extra, etapa: para });
  const seguir = (extra: Parameters<typeof salvarPerfil>[0] = {}, vitoria = false) =>
    ir(proxima(etapa, { pagante, vitoria, emTeste: !!perfil.teste_iniciado_em, feitos: extra.config_feita ?? perfil.config_feita }), extra);
  const marcarFeito = (passo: PassoConfig): PassoConfig[] => CONFIG.filter((c) => c === passo || perfil.config_feita.includes(c));

  const escolher = (campo: keyof Respostas) => (valor: string) => seguir({ respostas: responder(r, campo, valor) });
  const voltarPara = anterior(etapa);
  const fase = CONFIG.includes(etapa as PassoConfig) ? CONFIG.indexOf(etapa as PassoConfig) + 1 : 0;

  let tela: ReactNode;
  switch (etapa) {
    case 'acolhimento':
      tela = (
        <Tela titulo="Vamos montar a sua clínica no app em poucos minutos, do jeito que funciona para você." refTitulo={titulo}
          sub="Primeiro, vamos entender a sua rotina. Sem telas de funcionalidades.">
          <button type="button" className="botao ob-principal" disabled={salvando} onClick={() => void seguir()}>
            Começar
          </button>
        </Tela>
      );
      break;
    case 'papel':
      tela = <Escolha refTitulo={titulo} pergunta="Qual é o seu papel na clínica?" opcoes={PAPEIS} valor={r.papel} ocupado={salvando} aoEscolher={escolher('papel')} />;
      break;
    case 'objetivo':
      tela = (
        <Escolha refTitulo={titulo} pergunta={`O que você mais quer resolver ${t.na}?`}
          sub={t.sub.objetivo} opcoes={OBJETIVOS} valor={r.objetivo} ocupado={salvando} aoEscolher={escolher('objetivo')} />
      );
      break;
    case 'detalhe': {
      const d = r.objetivo ? DETALHE[r.objetivo] : null;
      tela = d ? (
        <Escolha refTitulo={titulo} pergunta={d.pergunta} opcoes={d.opcoes} valor={r.detalhe} ocupado={salvando} aoEscolher={escolher('detalhe')} />
      ) : (
        <Tela titulo="Falta escolher o objetivo." refTitulo={titulo}>
          <button type="button" className="botao" onClick={() => void ir('objetivo')}>Escolher objetivo</button>
        </Tela>
      );
      break;
    }
    case 'evitar':
      tela = (
        <Tela titulo="O que você quer evitar a todo custo?" refTitulo={titulo} sub={`${t.sub.evitar ?? ''} Escolha até ${MAX_EVITAR}.`}>
          <div className="ob-opcoes" role="group" aria-label="Escolha até 2">
            {EVITAR.map((o) => {
              const marcado = r.evitar.includes(o.valor);
              const cheio = !marcado && r.evitar.length >= MAX_EVITAR;
              return (
                <button key={o.valor} type="button" className="ob-opcao" aria-pressed={marcado} disabled={cheio || salvando}
                  onClick={() => setPerfil({ ...perfil, respostas: { ...r, evitar: alternarEvitar(r.evitar, o.valor) } })}>
                  <span className="ob-marca ob-marca--quadrada" aria-hidden="true" />
                  {o.rotulo}
                </button>
              );
            })}
          </div>
          <button type="button" className="botao ob-principal" disabled={!r.evitar.length || salvando} onClick={() => void seguir({ respostas: r })}>
            Continuar
          </button>
        </Tela>
      );
      break;
    case 'cadeiras':
      tela = (
        <Escolha refTitulo={titulo} antes="Como é a sua clínica hoje?" pergunta="Quantas cadeiras ou dentistas atendendo?" sub={t.sub.cadeiras}
          opcoes={CADEIRAS} valor={r.cadeiras} ocupado={salvando} aoEscolher={escolher('cadeiras')} lado />
      );
      break;
    case 'atendimentos':
      tela = (
        <Escolha refTitulo={titulo} antes="Como é a sua clínica hoje?" pergunta="Quantos atendimentos por semana?"
          opcoes={ATENDIMENTOS} valor={r.atendimentos} ocupado={salvando} aoEscolher={escolher('atendimentos')} lado />
      );
      break;
    case 'como_agenda':
      tela = (
        <Escolha refTitulo={titulo} pergunta="Como vocês agendam hoje?" sub={t.sub.como_agenda} opcoes={COMO_AGENDA} valor={r.como_agenda}
          ocupado={salvando} aoEscolher={escolher('como_agenda')} />
      );
      break;
    case 'resumo':
      tela = (
        <Tela titulo={frasesResumo(r)} refTitulo={titulo} sub="Vamos montar o seu plano.">
          <dl className="ob-resumo">
            <Linha nome="Papel" valor={rotulo(PAPEIS, r.papel)} mudar={() => void ir('papel')} />
            <Linha nome="Objetivo" valor={rotulo(OBJETIVOS, r.objetivo)} mudar={() => void ir('objetivo')} />
            <Linha nome="Hoje" valor={r.objetivo ? rotulo(DETALHE[r.objetivo].opcoes, r.detalhe) : ''} mudar={() => void ir('detalhe')} />
            <Linha nome="Evitar" valor={r.evitar.map((e) => rotulo(EVITAR, e)).join(' e ')} mudar={() => void ir('evitar')} />
            <Linha nome="Clínica" valor={`${rotulo(CADEIRAS, r.cadeiras)} ${r.cadeiras === '1' ? 'cadeira' : 'cadeiras'}, ${rotulo(ATENDIMENTOS, r.atendimentos).toLowerCase()} atendimentos por semana`} mudar={() => void ir('cadeiras')} />
            <Linha nome="Agenda" valor={rotulo(COMO_AGENDA, r.como_agenda)} mudar={() => void ir('como_agenda')} />
          </dl>
          <button type="button" className="botao ob-principal" disabled={salvando} onClick={() => void seguir()}>
            Ver meu plano
          </button>
        </Tela>
      );
      break;
    case 'plano': {
      const passos = planoPersonalizado(r);
      tela = (
        <Tela titulo={`Seu plano para ${r.objetivo ? RESULTADO[r.objetivo].quer : ''}`} refTitulo={titulo} sub={porQue(r)}>
          <ol className="ob-plano">
            {passos.map((p, i) => (
              <li key={p.id}>
                <span className="ob-plano-num" aria-hidden="true">{i + 1}</span>
                <div>
                  <strong>{p.titulo}</strong>
                  <p>{p.texto}</p>
                </div>
              </li>
            ))}
          </ol>
          {fraseEvitar(r) && <p className="ob-evitar">{fraseEvitar(r)}</p>}
          <button type="button" className="botao ob-principal" disabled={salvando} onClick={() => void seguir()}>
            Quero esse resultado
          </button>
        </Tela>
      );
      break;
    }
    case 'teste':
      tela = (
        <Tela refTitulo={titulo} titulo={`Comece seu teste grátis e veja ${r.objetivo ? RESULTADO[r.objetivo].acontecer : 'o resultado'} acontecer ${t.na}.`}
          sub="Cancele quando quiser.">
          <button type="button" className="botao ob-principal" disabled={salvando} onClick={() => void salvar({}, comecarTeste)}>
            Começar teste grátis
          </button>
          <p className="ob-letra">14 dias grátis, sem cartão agora.</p>
        </Tela>
      );
      break;
    case 'agenda':
      tela = (
        <ConfigAgenda refTitulo={titulo} r={r} ocupado={salvando}
          aoCriar={() => void seguir({ config_feita: marcarFeito('agenda') })} aoPular={() => void seguir()} />
      );
      break;
    case 'equipe':
      tela = (
        <ConfigEquipe refTitulo={titulo} sozinho={atendeSozinho(r)} inicial={perfil.equipe} ocupado={salvando}
          aoSalvar={(equipe) => void seguir({ equipe, config_feita: marcarFeito('equipe') })} aoPular={() => void seguir()} />
      );
      break;
    case 'lembretes':
      tela = (
        <ConfigLembretes refTitulo={titulo} clinica={clinica} ocupado={salvando}
          aoConfirmar={async () => {
            const ok = await salvar({}, registrarVitoria);
            if (ok) await seguir({ config_feita: marcarFeito('lembretes') }, true);
          }}
          aoPular={() => void seguir()} />
      );
      break;
    case 'vitoria':
      tela = (
        <Tela refTitulo={titulo} titulo="Primeira consulta confirmada!" sub={VITORIA[r.objetivo ?? 'faltas']}>
          <div className="ob-vitoria" aria-hidden="true">✓</div>
          <button type="button" className="botao ob-principal" disabled={salvando} onClick={() => void ir('fim')}>
            Ir para o meu início
          </button>
        </Tela>
      );
      break;
    default:
      tela = null;
  }

  return (
    <div className="ob">
      <header className="ob-topo">
        <div className="ob-topo-linha">
          {voltarPara ? (
            <button type="button" className="ob-voltar" disabled={salvando} onClick={() => void ir(voltarPara)}>
              ‹ Voltar
            </button>
          ) : (
            <span className="marca ob-marca-app"><span className="marca-dente" aria-hidden="true" />DentFlow</span>
          )}
          {fase > 0 ? <span className="ob-fase">Passo {fase} de 3</span> : <span />}
          <button type="button" className="link ob-sair" onClick={aoSair}>Sair</button>
        </div>
        {fase === 0 && etapa !== 'teste' && etapa !== 'vitoria' && (
          <div className="ob-barra" role="progressbar" aria-label="Progresso" aria-valuemin={0} aria-valuemax={100} aria-valuenow={progresso(etapa)}>
            <span style={{ width: `${progresso(etapa)}%` }} />
          </div>
        )}
        {fase > 0 && (
          <div className="ob-barra" role="progressbar" aria-label="Configuração" aria-valuemin={0} aria-valuemax={3} aria-valuenow={fase}>
            <span style={{ width: `${(fase / 3) * 100}%` }} />
          </div>
        )}
      </header>
      <main className="ob-corpo">
        {erro && <p className="erro" role="alert">{erro}</p>}
        {tela}
      </main>
    </div>
  );
}

const VITORIA: Record<string, string> = {
  faltas: 'É assim que as faltas começam a cair: uma confirmação por vez, em um toque.',
  agenda: 'Horário confirmado é horário que não vira buraco. O próximo é tão rápido quanto este.',
  retorno: 'Paciente confirmado é paciente que volta. Agora é repetir com o próximo retorno.',
  financeiro: 'Consulta confirmada é atendimento feito e recebimento no mês. O financeiro começa aqui.',
  whatsapp: 'Uma confirmação sem digitar nada. Imagine isso em todas as consultas do dia.',
};

function Tela({ titulo, sub, children, refTitulo }: { titulo: string; sub?: string; children: ReactNode; refTitulo: React.RefObject<HTMLHeadingElement | null> }) {
  return (
    <section className="ob-tela">
      <h1 ref={refTitulo} tabIndex={-1}>{titulo}</h1>
      {sub && <p className="ob-sub">{sub}</p>}
      {children}
    </section>
  );
}

function Escolha({ pergunta, antes, sub, opcoes, valor, ocupado, aoEscolher, lado, refTitulo }: {
  pergunta: string; antes?: string; sub?: string; opcoes: Opcao[]; valor: string | null; ocupado: boolean;
  aoEscolher: (v: string) => void; lado?: boolean; refTitulo: React.RefObject<HTMLHeadingElement | null>;
}) {
  return (
    <section className="ob-tela">
      {antes && <p className="ob-antes">{antes}</p>}
      <h1 ref={refTitulo} tabIndex={-1}>{pergunta}</h1>
      {sub && <p className="ob-sub">{sub}</p>}
      <div className={`ob-opcoes${lado ? ' ob-opcoes--lado' : ''}`} role="radiogroup" aria-label={pergunta}>
        {opcoes.map((o) => (
          <button key={o.valor} type="button" role="radio" aria-checked={valor === o.valor} className="ob-opcao" disabled={ocupado}
            onClick={() => aoEscolher(o.valor)}>
            <span className="ob-marca" aria-hidden="true" />
            {o.rotulo}
          </button>
        ))}
      </div>
    </section>
  );
}

function Linha({ nome, valor, mudar }: { nome: string; valor: string; mudar: () => void }) {
  return (
    <div className="ob-resumo-linha">
      <dt>{nome}</dt>
      <dd>{valor}</dd>
      <button type="button" className="link" onClick={mudar} aria-label={`Mudar ${nome.toLowerCase()}`}>Mudar</button>
    </div>
  );
}

// ---------- Configuração rápida (depois do teste) ----------

function ConfigAgenda({ r, ocupado, aoCriar, aoPular, refTitulo }: {
  r: Respostas; ocupado: boolean; aoCriar: () => void; aoPular: () => void; refTitulo: React.RefObject<HTMLHeadingElement | null>;
}) {
  const amanha = isoDia(somaDias(new Date(), 1));
  const [f, setF] = useState({ nome: '', telefone: '', dia: amanha, hora: '09:00' });
  const [erro, setErro] = useState('');
  const [enviando, setEnviando] = useState(false);
  const de = r.como_agenda === 'planilha' ? 'da planilha' : r.como_agenda === 'whatsapp_papel' ? 'do caderno ou do WhatsApp' : 'do sistema de hoje';

  const enviar = async (e: FormEvent) => {
    e.preventDefault();
    setErro('');
    setEnviando(true);
    try {
      const p = await api<Paciente>('/pacientes', { method: 'POST', body: { nome: f.nome, telefone: f.telefone || null } });
      await api<Consulta>('/consultas', { method: 'POST', body: { paciente_id: p.id, inicio: `${f.dia}T${f.hora}`, duracao_min: 30 } });
      aoCriar();
    } catch (er) {
      setErro((er as Error).message);
    } finally {
      setEnviando(false);
    }
  };

  return (
    <section className="ob-tela">
      <p className="ob-antes">Sua agenda</p>
      <h1 ref={refTitulo} tabIndex={-1}>Coloque na agenda a próxima consulta {de}</h1>
      <p className="ob-sub">Uma já basta para começar. As outras você passa quando quiser.</p>
      <form className="ob-form" onSubmit={enviar}>
        <label className="campo">
          Nome do paciente
          <input required minLength={2} value={f.nome} onChange={(e) => setF({ ...f, nome: e.target.value })} autoComplete="off" />
        </label>
        <label className="campo">
          WhatsApp do paciente
          <input inputMode="tel" placeholder="(91) 98888-7777" value={f.telefone} onChange={(e) => setF({ ...f, telefone: e.target.value })} />
        </label>
        <div className="duas">
          <label className="campo">
            Dia
            <input type="date" required value={f.dia} onChange={(e) => setF({ ...f, dia: e.target.value })} />
          </label>
          <label className="campo">
            Hora
            <input type="time" required step={300} value={f.hora} onChange={(e) => setF({ ...f, hora: e.target.value })} />
          </label>
        </div>
        {erro && <p className="erro" role="alert">{erro}</p>}
        <button type="submit" className="botao ob-principal" disabled={enviando || ocupado}>Colocar na agenda</button>
      </form>
      {vemDeSistema(r) && (
        <p className="ob-letra">Vindo de outro sistema? Peça ao suporte do DentFlow para trazer a sua lista de pacientes.</p>
      )}
      <button type="button" className="link ob-pular" onClick={aoPular} disabled={ocupado}>Fazer depois</button>
    </section>
  );
}

const FUNCOES: Opcao<Membro['funcao']>[] = [
  { valor: 'secretaria', rotulo: 'Secretária ou recepção' },
  { valor: 'dentista', rotulo: 'Dentista' },
  { valor: 'outro', rotulo: 'Outro' },
];

function ConfigEquipe({ sozinho, inicial, ocupado, aoSalvar, aoPular, refTitulo }: {
  sozinho: boolean; inicial: Membro[]; ocupado: boolean; aoSalvar: (m: Membro[]) => void; aoPular: () => void;
  refTitulo: React.RefObject<HTMLHeadingElement | null>;
}) {
  const [lista, setLista] = useState<Membro[]>(inicial);
  const [novo, setNovo] = useState<Membro>({ nome: '', funcao: sozinho ? 'secretaria' : 'dentista', email: '' });

  const adicionar = (e: FormEvent) => {
    e.preventDefault();
    if (!novo.nome.trim()) return;
    setLista([...lista, { ...novo, email: novo.email?.trim() || null }]);
    setNovo({ ...novo, nome: '', email: '' });
  };

  return (
    <section className="ob-tela">
      <p className="ob-antes">Sua equipe</p>
      <h1 ref={refTitulo} tabIndex={-1}>{sozinho ? 'Alguém trabalha com você?' : 'Quem mais faz parte da equipe?'}</h1>
      <p className="ob-sub">
        {sozinho ? 'Se tiver alguém na recepção, coloque aqui.' : 'Dentistas e quem cuida da agenda.'} O acesso de cada pessoa é liberado pelo suporte do DentFlow em até 1 dia útil.
      </p>
      {lista.length > 0 && (
        <ul className="ob-equipe">
          {lista.map((m, i) => (
            <li key={`${m.nome}-${i}`}>
              <span><strong>{m.nome}</strong> · {rotulo(FUNCOES, m.funcao)}{m.email ? ` · ${m.email}` : ''}</span>
              <button type="button" className="link" onClick={() => setLista(lista.filter((_, j) => j !== i))} aria-label={`Tirar ${m.nome}`}>Tirar</button>
            </li>
          ))}
        </ul>
      )}
      <form className="ob-form" onSubmit={adicionar}>
        <div className="duas">
          <label className="campo">
            Nome
            <input value={novo.nome} maxLength={120} onChange={(e) => setNovo({ ...novo, nome: e.target.value })} autoComplete="off" />
          </label>
          <label className="campo">
            Função
            <select value={novo.funcao} onChange={(e) => setNovo({ ...novo, funcao: e.target.value as Membro['funcao'] })}>
              {FUNCOES.map((o) => <option key={o.valor} value={o.valor}>{o.rotulo}</option>)}
            </select>
          </label>
        </div>
        <label className="campo">
          E-mail (opcional)
          <input type="email" value={novo.email ?? ''} onChange={(e) => setNovo({ ...novo, email: e.target.value })} autoComplete="off" />
        </label>
        <button type="submit" className="botao secundario" disabled={!novo.nome.trim()}>Adicionar</button>
      </form>
      <button type="button" className="botao ob-principal" disabled={ocupado || (!sozinho && lista.length === 0)} onClick={() => aoSalvar(lista)}>
        {lista.length ? 'Continuar' : 'Só eu, por enquanto'}
      </button>
      <button type="button" className="link ob-pular" onClick={aoPular} disabled={ocupado}>Fazer depois</button>
    </section>
  );
}

function ConfigLembretes({ clinica, ocupado, aoConfirmar, aoPular, refTitulo }: {
  clinica: string; ocupado: boolean; aoConfirmar: () => Promise<void>; aoPular: () => void; refTitulo: React.RefObject<HTMLHeadingElement | null>;
}) {
  const [consulta, setConsulta] = useState<Consulta | null | undefined>(undefined);
  const [erro, setErro] = useState('');

  useEffect(() => {
    const hoje = new Date();
    api<Consulta[]>(`/consultas?de=${isoDia(hoje)}&ate=${isoDia(somaDias(hoje, 30))}`)
      .then((l) => setConsulta(l.find((c) => c.status === 'agendada') ?? null))
      .catch(() => setConsulta(null));
  }, []);

  const confirmar = async () => {
    if (!consulta) return;
    setErro('');
    try {
      await api<Consulta>(`/consultas/${consulta.id}/status`, { method: 'PATCH', body: { status: 'confirmada' } });
      await aoConfirmar();
    } catch (e) {
      setErro((e as Error).message);
    }
  };

  const primeiro = consulta?.paciente_nome.split(' ')[0] ?? '';
  const link = consulta ? linkConfirmacao(consulta.paciente_nome, consulta.paciente_telefone, consulta.inicio, clinica) : null;

  return (
    <section className="ob-tela">
      <p className="ob-antes">Lembretes e confirmações</p>
      {consulta === undefined ? (
        <h1 ref={refTitulo} tabIndex={-1}>Procurando a próxima consulta…</h1>
      ) : consulta ? (
        <>
          <h1 ref={refTitulo} tabIndex={-1}>Confirme a consulta de {primeiro}</h1>
          <p className="ob-sub">
            {diaLongo(new Date(`${consulta.inicio.slice(0, 10)}T12:00:00`))}, às {hora(consulta.inicio)}. A mensagem já vai pronta: é só enviar.
          </p>
          {link && (
            <a className="botao whatsapp ob-principal" href={link} target="_blank" rel="noopener noreferrer">
              Enviar confirmação no WhatsApp
            </a>
          )}
          <button type="button" className={`botao ob-principal${link ? ' secundario' : ''}`} disabled={ocupado} onClick={() => void confirmar()}>
            {primeiro} confirmou
          </button>
          {erro && <p className="erro" role="alert">{erro}</p>}
        </>
      ) : (
        <>
          <h1 ref={refTitulo} tabIndex={-1}>Sua primeira confirmação sai daqui</h1>
          <p className="ob-sub">Assim que houver uma consulta marcada, a confirmação vai pelo WhatsApp em um toque, direto da agenda.</p>
        </>
      )}
      <button type="button" className="link ob-pular" onClick={aoPular} disabled={ocupado}>
        {consulta ? 'Fazer depois' : 'Ir para o meu início'}
      </button>
    </section>
  );
}
