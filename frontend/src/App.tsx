import { useEffect, useState } from 'react';
import { lerSessao, quandoSessaoExpirar, salvarSessao, type Sessao } from './lib/api';
import { avisoDoPlano, usePlano, type MeuPlano } from './lib/plano';
import { Agenda } from './screens/Agenda';
import { Financeiro } from './screens/Financeiro';
import { Login } from './screens/Login';
import { Pacientes } from './screens/Pacientes';
import { Plano } from './screens/Plano';

export const APP_NOME = 'DentFlow';

type Aba = 'agenda' | 'pacientes' | 'financeiro' | 'plano';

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

  return (
    <div className="shell">
      <nav className="rail" aria-label="Menu principal">
        <div className="marca">
          <span className="marca-dente" aria-hidden="true" />
          <span>{APP_NOME}</span>
        </div>
        <button type="button" className="rail-item" aria-current={aba === 'agenda' ? 'page' : undefined} onClick={() => setAba('agenda')}>
          <IconeAgenda />
          <span>Agenda</span>
        </button>
        <button type="button" className="rail-item" aria-current={aba === 'pacientes' ? 'page' : undefined} onClick={() => setAba('pacientes')}>
          <IconePacientes />
          <span>Pacientes</span>
        </button>
        <button type="button" className="rail-item" aria-current={aba === 'financeiro' ? 'page' : undefined} onClick={() => setAba('financeiro')}>
          <IconeFinanceiro />
          <span>Financeiro</span>
        </button>
        <button type="button" className="rail-item" aria-current={aba === 'plano' ? 'page' : undefined} onClick={() => setAba('plano')}>
          <IconePlano />
          <span>Plano</span>
        </button>
        <div className="rail-rodape">
          <span className="rail-quem">
            {sessao.nome}
            <small>{sessao.clinica}</small>
          </span>
          <button type="button" className="link" onClick={sair}>
            Sair
          </button>
        </div>
      </nav>
      <main className="conteudo">
        {faixa && aba !== 'plano' && <FaixaPlano texto={faixa} plano={plano} irPara={() => setAba('plano')} />}
        {aba === 'agenda' && <Agenda clinica={sessao.clinica} />}
        {aba === 'pacientes' && <Pacientes />}
        {aba === 'financeiro' && <Financeiro clinica={sessao.clinica} />}
        {aba === 'plano' && <Plano plano={plano} aoMudar={recarregar} retorno={retorno} />}
      </main>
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
