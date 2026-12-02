import { useEffect, useState } from 'react';
import { lerSessao, quandoSessaoExpirar, salvarSessao, type Sessao } from './lib/api';
import { Agenda } from './screens/Agenda';
import { Financeiro } from './screens/Financeiro';
import { Login } from './screens/Login';
import { Pacientes } from './screens/Pacientes';
import { MenuLateral, type Aba } from './components/MenuLateral';

export { APP_NOME } from './lib/marca';

export function App() {
  const [sessao, setSessao] = useState<Sessao | null>(lerSessao);
  const [aba, setAba] = useState<Aba>('agenda');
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

  return (
    <div className="shell">
      <MenuLateral aba={aba} onAba={setAba} nome={sessao.nome} clinica={sessao.clinica} onSair={sair} />
      <main className="conteudo">
        {aba === 'agenda' && <Agenda clinica={sessao.clinica} />}
        {aba === 'pacientes' && <Pacientes />}
        {aba === 'financeiro' && <Financeiro clinica={sessao.clinica} />}
      </main>
    </div>
  );
}
