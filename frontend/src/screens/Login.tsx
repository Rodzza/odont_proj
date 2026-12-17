import { useEffect, useState, type FormEvent } from 'react';
import { AuraCarregando } from '../components/AuraCarregando';
import { Rodape } from '../components/Rodape';
import { api, esperarServidor, type Sessao } from '../lib/api';

export function Login({ onEntrar, aviso, aoCriarConta }: { onEntrar: (s: Sessao) => void; aviso?: string; aoCriarConta?: () => void }) {
  const [email, setEmail] = useState('');
  const [senha, setSenha] = useState('');
  const [erro, setErro] = useState('');
  const [enviando, setEnviando] = useState(false);
  // Enquanto o servidor acorda, a animação cobre a tela (o login só funcionaria depois).
  const [acordando, setAcordando] = useState(true);
  const [demorando, setDemorando] = useState(false);

  useEffect(() => {
    const ctrl = new AbortController();
    const lento = window.setTimeout(() => setDemorando(true), 5_000);
    void esperarServidor(90_000, ctrl.signal).then(() => {
      if (ctrl.signal.aborted) return;
      window.clearTimeout(lento);
      setAcordando(false); // respondeu ou desistiu: mostra o formulário (um erro aparece ao entrar)
    });
    return () => {
      ctrl.abort();
      window.clearTimeout(lento);
    };
  }, []);

  const carregando = acordando || enviando;

  const entrar = async (e: FormEvent) => {
    e.preventDefault();
    setErro('');
    setEnviando(true);
    try {
      onEntrar(await api<Sessao>('/auth/login', { method: 'POST', body: { email, senha } }));
    } catch (err) {
      setErro((err as Error).message);
    }
    setEnviando(false);
  };

  return (
    <div className="login">
      <AuraCarregando
        ativo={carregando}
        mensagem={enviando ? 'Entrando no consultório…' : 'Preparando o DentFlow…'}
        detalhe={!enviando && demorando ? 'Na primeira visita do dia o servidor leva até um minuto para acordar. Já estamos quase lá.' : undefined}
      />
      <form className="login-cartao" onSubmit={entrar} noValidate inert={carregando || undefined}>
        <span className="marca-dente grande" aria-hidden="true" />
        <h1>Entrar no consultório</h1>
        {aviso && <p className="aviso">{aviso}</p>}
        <label className="campo">
          <span>E-mail</span>
          <input type="email" autoComplete="username" required value={email} onChange={(e) => setEmail(e.target.value)} />
        </label>
        <label className="campo">
          <span>Senha</span>
          <input type="password" autoComplete="current-password" required value={senha} onChange={(e) => setSenha(e.target.value)} />
        </label>
        {erro && (
          <p className="erro" role="alert">
            {erro}
          </p>
        )}
        <button type="submit" className="botao" disabled={enviando || !email || !senha}>
          {enviando ? 'Entrando…' : 'Entrar'}
        </button>
        {aoCriarConta && (
          <p className="login-convite">
            Ainda não tem conta?{' '}
            <button type="button" className="link" onClick={aoCriarConta}>Criar conta</button>
          </p>
        )}
        <p className="muted pequeno login-legal">
          Ao entrar, seus dados de acesso são tratados conforme a <a href="/#privacidade" target="_blank" rel="noopener">Política de Privacidade</a>.
        </p>
      </form>
      <Rodape />
    </div>
  );
}
