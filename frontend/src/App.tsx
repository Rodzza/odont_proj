import { useCallback, useEffect, useState } from 'react';
import { Tour } from './components/Tour';
import { BotaoUpgrade, DicaUpgrade } from './components/Upgrade';
import { marcarTourVisto, passosDoTour } from './lib/ajuda';
import { api, lerSessao, quandoSessaoExpirar, salvarSessao, type Sessao } from './lib/api';
import { lerPerfil, salvarPerfil, type Etapa, type Perfil } from './lib/onboarding';
import { avisoDoPlano, mostraUpgrade, temRecurso, usePlano, type MeuPlano, type Recurso } from './lib/plano';
import { Agenda } from './screens/Agenda';
import { Ajuda } from './screens/Ajuda';
import { Financeiro } from './screens/Financeiro';
import { Inicio } from './screens/Inicio';
import { Login } from './screens/Login';
import { Onboarding } from './screens/Onboarding';
import { Pacientes } from './screens/Pacientes';
import { Plano } from './screens/Plano';

export const APP_NOME = 'DentFlow';

type Aba = 'inicio' | 'agenda' | 'pacientes' | 'financeiro' | 'plano' | 'ajuda';

/** Recurso do plano de cima lembrado em cada tela (só aparece para quem não tem). */
const DICA: Partial<Record<Aba, Recurso>> = { agenda: 'lembrete_whatsapp', financeiro: 'painel_financeiro' };

const RETORNO: Record<string, string> = {
  ok: 'Pagamento recebido! Seu plano novo ativa em alguns segundos.',
  cancelado: 'Pagamento não concluído. Nada foi cobrado.',
  voltou: '',
};

/** Volta da Stripe (?plano=ok): abre a tela Plano com o aviso e limpa o endereço. */
function lerRetorno(): string | null {
  const v = new URLSearchParams(window.location.search).get('plano');
  if (v === null) return null;
  window.history.replaceState(null, '', window.location.pathname);
  return RETORNO[v] ?? '';
}

export function App() {
  const [sessao, setSessao] = useState<Sessao | null>(lerSessao);
  const [retorno] = useState(lerRetorno);
  const [aba, setAba] = useState<Aba>(retorno === null ? 'agenda' : 'plano');
  const [aviso, setAviso] = useState('');

  useEffect(() => {
    quandoSessaoExpirar(() => {
      setSessao(null);
      setAviso('Sua sessão expirou. Entre de novo.');
    });
  }, []);

  if (!sessao) {
    return (
      <Login
        aviso={aviso}
        onEntrar={(s) => {
          salvarSessao(s);
          setSessao(s);
          setAviso('');
        }}
      />
    );
  }

  const sair = () => {
    // Invalida a sessão no servidor (um token copiado para de valer); segue mesmo se a rede falhar.
    void api('/auth/logout', { method: 'POST' }).catch(() => {});
    salvarSessao(null);
    setSessao(null);
  };

  return <Logado sessao={sessao} aba={aba} setAba={setAba} sair={sair} retorno={retorno ?? ''} />;
}

function Logado({ sessao, aba, setAba, sair, retorno }: { sessao: Sessao; aba: Aba; setAba: (a: Aba) => void; sair: () => void; retorno: string }) {
  const { plano, recarregar } = usePlano();
  // Voltando do pagamento, o webhook pode chegar uns segundos depois: confere de novo.
  useEffect(() => {
    if (!retorno) return;
    const t = window.setTimeout(recarregar, 4000);
    return () => window.clearTimeout(t);
  }, [retorno, recarregar]);
  const faixa = avisoDoPlano(plano);

  // O onboarding guiado substitui o tour no primeiro acesso; o tour continua em Ajuda.
  const [tour, setTour] = useState(false);
  // Perfil da clínica: undefined = carregando; null = sem resposta (segue sem onboarding).
  const [perfil, setPerfil] = useState<Perfil | null | undefined>(undefined);
  useEffect(() => {
    lerPerfil()
      .then((p) => {
        setPerfil(p);
        if (p.concluido && !p.mostrar && !retorno) setAba('inicio'); // tela inicial personalizada
      })
      .catch(() => setPerfil(null)); // sem resposta: não atrapalha quem quer trabalhar
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const retomar = useCallback((etapa: Etapa) => {
    salvarPerfil({ etapa }).then(setPerfil).catch(() => {});
  }, []);
  const fimDoTour = useCallback(() => {
    setTour(false);
    marcarTourVisto().catch(() => {});
  }, []);
  const upgrade = mostraUpgrade(plano);
  const [dicasFechadas, setDicasFechadas] = useState<Recurso[]>([]);
  const dica = DICA[aba];
  const mostraDica = dica && !temRecurso(plano, dica) && !dicasFechadas.includes(dica);

  if (perfil === undefined) return <p className="muted carregando-app">Carregando…</p>;
  if (perfil?.mostrar) {
    const pagante = !!plano && plano.plano !== 'fundador' && (plano.situacao === 'ativa' || plano.situacao === 'atrasada');
    return (
      <Onboarding perfil={perfil} clinica={sessao.clinica} pagante={pagante} aoSair={sair}
        aoTerminar={(p) => {
          setPerfil(p);
          setAba(p.concluido ? 'inicio' : 'agenda');
        }} />
    );
  }

  return (
    <div className="shell">
      <nav className="rail" aria-label="Menu principal">
        <div className="marca">
          <span className="marca-dente" aria-hidden="true" />
          <span>{APP_NOME}</span>
        </div>
        {perfil?.concluido && (
          <button type="button" className="rail-item" data-tour="inicio" aria-current={aba === 'inicio' ? 'page' : undefined} onClick={() => setAba('inicio')}>
            <IconeInicio />
            <span>Início</span>
          </button>
        )}
        <button type="button" className="rail-item" data-tour="agenda" aria-current={aba === 'agenda' ? 'page' : undefined} onClick={() => setAba('agenda')}>
          <IconeAgenda />
          <span>Agenda</span>
        </button>
        <button type="button" className="rail-item" data-tour="pacientes" aria-current={aba === 'pacientes' ? 'page' : undefined} onClick={() => setAba('pacientes')}>
          <IconePacientes />
          <span>Pacientes</span>
        </button>
        <button type="button" className="rail-item" data-tour="financeiro" aria-current={aba === 'financeiro' ? 'page' : undefined} onClick={() => setAba('financeiro')}>
          <IconeFinanceiro />
          <span>Financeiro</span>
        </button>
        <button type="button" className="rail-item" data-tour="plano" aria-current={aba === 'plano' ? 'page' : undefined} onClick={() => setAba('plano')}>
          <IconePlano />
          <span>Plano</span>
        </button>
        <button type="button" className="rail-item" data-tour="ajuda" aria-current={aba === 'ajuda' ? 'page' : undefined} onClick={() => setAba('ajuda')}>
          <IconeAjuda />
          <span>Ajuda</span>
        </button>
        {upgrade && <BotaoUpgrade onClick={() => setAba('plano')} />}
        <div className="rail-rodape">
          <span className="rail-quem">
            <strong>{sessao.nome}</strong>
            <small title={sessao.clinica}>{sessao.clinica}</small>
          </span>
          <button type="button" className="rail-sair" onClick={sair}>
            <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
              <path d="M14 4h4a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-4M10 16l-4-4 4-4M6 12h10" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
            Sair
          </button>
        </div>
      </nav>
      <main className="conteudo">
        {faixa && aba !== 'plano' && <FaixaPlano texto={faixa} plano={plano} irPara={() => setAba('plano')} />}
        {mostraDica && (
          <DicaUpgrade recurso={dica} aoVerPlanos={() => setAba('plano')} aoFechar={() => setDicasFechadas((d) => [...d, dica])} />
        )}
        {aba === 'inicio' && perfil?.concluido && <Inicio perfil={perfil} nome={sessao.nome} irPara={setAba} retomar={retomar} />}
        {aba === 'agenda' && <Agenda clinica={sessao.clinica} />}
        {aba === 'pacientes' && <Pacientes />}
        {aba === 'financeiro' && <Financeiro clinica={sessao.clinica} />}
        {aba === 'plano' && <Plano plano={plano} aoMudar={recarregar} retorno={retorno} />}
        {aba === 'ajuda' && <Ajuda plano={plano} aoRever={() => setTour(true)} aoVerPlanos={() => setAba('plano')} />}
      </main>
      {tour && <Tour passos={passosDoTour(upgrade)} aoTerminar={fimDoTour} />}
    </div>
  );
}

function FaixaPlano({ texto, plano, irPara }: { texto: string; plano: MeuPlano | null; irPara: () => void }) {
  return (
    <p className={`${plano?.situacao === 'suspensa' ? 'erro' : 'aviso'} faixa-plano`} role="status">
      {texto}{' '}
      <button type="button" className="link" onClick={irPara}>
        Ver plano
      </button>
    </p>
  );
}

function IconeInicio() {
  return (
    <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
      <path d="M4 10.5 12 4l8 6.5V19a1.5 1.5 0 0 1-1.5 1.5H15v-5.5H9v5.5H5.5A1.5 1.5 0 0 1 4 19z" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />
    </svg>
  );
}

function IconeAjuda() {
  return (
    <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
      <circle cx="12" cy="12" r="8.5" fill="none" stroke="currentColor" strokeWidth="1.8" />
      <path d="M9.6 9.4a2.5 2.5 0 1 1 3.4 2.3c-.6.3-1 .8-1 1.5v.4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
      <circle cx="12" cy="16.8" r="1.1" fill="currentColor" />
    </svg>
  );
}

function IconePlano() {
  return (
    <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
      <rect x="3" y="5.5" width="18" height="13" rx="2.5" fill="none" stroke="currentColor" strokeWidth="1.8" />
      <path d="M3 10h18M7 15h4" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  );
}

function IconeAgenda() {
  return (
    <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
      <rect x="3.5" y="5" width="17" height="15" rx="2.5" fill="none" stroke="currentColor" strokeWidth="1.8" />
      <path d="M3.5 10h17M8 3v4M16 3v4" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  );
}
function IconePacientes() {
  return (
    <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
      <circle cx="12" cy="8.5" r="3.8" fill="none" stroke="currentColor" strokeWidth="1.8" />
      <path d="M4.5 20c1.2-3.8 4-5.5 7.5-5.5s6.3 1.7 7.5 5.5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  );
}
function IconeFinanceiro() {
  return (
    <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
      <rect x="3" y="6" width="18" height="12" rx="2.5" fill="none" stroke="currentColor" strokeWidth="1.8" />
      <circle cx="12" cy="12" r="2.6" fill="none" stroke="currentColor" strokeWidth="1.8" />
      <path d="M6.5 9.5v5M17.5 9.5v5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  );
}
