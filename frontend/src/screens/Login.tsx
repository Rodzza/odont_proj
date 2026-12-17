import { useEffect, useState, type FormEvent } from 'react';
import { AuraCarregando } from '../components/AuraCarregando';
import { Rodape } from '../components/Rodape';
import { api, esperarServidor, type ApiError, type Sessao } from '../lib/api';

interface Desafio {
  precisa_2fa: true;
  desafio: string;
}

export function Login({ onEntrar, aviso, aoCriarConta }: { onEntrar: (s: Sessao) => void; aviso?: string; aoCriarConta?: () => void }) {
  const [email, setEmail] = useState('');
  const [senha, setSenha] = useState('');
  const [erro, setErro] = useState('');
  const [enviando, setEnviando] = useState(false);
  // Verificação em duas etapas: a senha certa devolve um desafio e falta o código do celular.
  const [desafio, setDesafio] = useState('');
  const [codigo, setCodigo] = useState('');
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
      if (desafio) {
        onEntrar(await api<Sessao>('/auth/2fa/entrar', { method: 'POST', body: { desafio, codigo } }));
      } else {
        const r = await api<Sessao | Desafio>('/auth/login', { method: 'POST', body: { email, senha } });
        if ('precisa_2fa' in r) {
          setDesafio(r.desafio);
          setSenha('');
        } else onEntrar(r);
      }
    } catch (err) {
      setErro((err as Error).message);
      // O desafio vale 5 minutos: depois disso volta para e-mail e senha.
      if (desafio && (err as ApiError).status === 401) {
        setDesafio('');
        setCodigo('');
      }
    }
    setEnviando(false);
  };

  const voltar = () => {
    setDesafio('');
    setCodigo('');
    setErro('');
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
        <h1>{desafio ? 'Verificação em duas etapas' : 'Entrar no consultório'}</h1>
        {aviso && !desafio && <p className="aviso">{aviso}</p>}
        {desafio ? (
          <>
            <p className="muted">Abra o aplicativo autenticador no celular e digite o código de 6 dígitos do DentFlow. Sem o celular, use um código de recuperação.</p>
            <label className="campo">
              <span>Código</span>
              <input
                inputMode="numeric"
                autoComplete="one-time-code"
                autoFocus
                maxLength={20}
                required
                value={codigo}
                onChange={(e) => setCodigo(e.target.value)}
              />
            </label>
          </>
        ) : (
          <>
            <label className="campo">
              <span>E-mail</span>
              <input type="email" autoComplete="username" required value={email} onChange={(e) => setEmail(e.target.value)} />
            </label>
            <label className="campo">
              <span>Senha</span>
              <input type="password" autoComplete="current-password" required value={senha} onChange={(e) => setSenha(e.target.value)} />
            </label>
          </>
        )}
        {erro && (
          <p className="erro" role="alert">
            {erro}
          </p>
        )}
        <button type="submit" className="botao" disabled={enviando || (desafio ? codigo.trim().length < 6 : !email || !senha)}>
          {enviando ? 'Entrando…' : desafio ? 'Confirmar código' : 'Entrar'}
        </button>
        {desafio && (
          <button type="button" className="link" onClick={voltar}>Voltar para e-mail e senha</button>
        )}
        {aoCriarConta && !desafio && (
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
