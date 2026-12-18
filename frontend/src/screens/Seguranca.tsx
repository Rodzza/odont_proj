import { useEffect, useState, type FormEvent } from 'react';
import { api, salvarSessao, type Sessao } from '../lib/api';
import './seguranca.css';

interface Situacao {
  ativo: boolean;
  codigos_restantes: number;
}
interface Config {
  segredo: string;
  uri: string;
  qr: string;
}

type Passo = 'situacao' | 'senha' | 'qr' | 'codigos' | 'codigos-novos' | 'desligar';

/** Segurança da conta: verificação em duas etapas (código do aplicativo autenticador no celular). */
export function Seguranca() {
  const [sit, setSit] = useState<Situacao | null>(null);
  const [passo, setPasso] = useState<Passo>('situacao');
  const [senha, setSenha] = useState('');
  const [codigo, setCodigo] = useState('');
  const [cfg, setCfg] = useState<Config | null>(null);
  const [codigos, setCodigos] = useState<string[]>([]);
  const [erro, setErro] = useState('');
  const [enviando, setEnviando] = useState(false);

  const carregar = async () => {
    try {
      setSit(await api<Situacao>('/auth/2fa'));
    } catch (e) {
      setErro((e as Error).message);
    }
  };
  useEffect(() => {
    void carregar();
  }, []);

  const recomecar = (p: Passo) => {
    setPasso(p);
    setSenha('');
    setCodigo('');
    setErro('');
  };

  const enviar = (f: () => Promise<void>) => async (e: FormEvent) => {
    e.preventDefault();
    setErro('');
    setEnviando(true);
    try {
      await f();
    } catch (err) {
      setErro((err as Error).message);
    }
    setEnviando(false);
  };

  const configurar = enviar(async () => {
    setCfg(await api<Config>('/auth/2fa/configurar', { method: 'POST', body: { senha } }));
    setSenha('');
    setPasso('qr');
  });

  const ativar = enviar(async () => {
    const r = await api<{ codigos: string[]; sessao: Sessao }>('/auth/2fa/ativar', { method: 'POST', body: { codigo } });
    salvarSessao(r.sessao); // as outras sessões caíram; esta continua com o token novo
    setCodigos(r.codigos);
    setCfg(null);
    setCodigo('');
    setPasso('codigos');
    await carregar();
  });

  const novosCodigos = enviar(async () => {
    const r = await api<{ codigos: string[] }>('/auth/2fa/novos-codigos', { method: 'POST', body: { codigo } });
    setCodigos(r.codigos);
    setCodigo('');
    setPasso('codigos');
    await carregar();
  });

  const desligar = enviar(async () => {
    await api('/auth/2fa/desativar', { method: 'POST', body: { senha, codigo } });
    recomecar('situacao');
    await carregar();
  });

  const campoCodigo = (
    <label className="campo curto">
      <span>Código do aplicativo</span>
      <input inputMode="numeric" autoComplete="one-time-code" maxLength={20} required value={codigo} onChange={(e) => setCodigo(e.target.value)} />
    </label>
  );
  const campoSenha = (
    <label className="campo curto">
      <span>Sua senha</span>
      <input type="password" autoComplete="current-password" required value={senha} onChange={(e) => setSenha(e.target.value)} />
    </label>
  );
  const erroMsg = erro && (
    <p className="erro" role="alert">
      {erro}
    </p>
  );

  return (
    <div className="pagina-seguranca">
      <header className="topo">
        <div>
          <h1 className="dia-titulo">Segurança da conta</h1>
          <p className="resumo">Proteja o acesso aos prontuários mesmo se alguém descobrir sua senha.</p>
        </div>
      </header>

      <section className="cartao-seg">
        <h2>Verificação em duas etapas</h2>
        <p className="muted">
          Além da senha, o DentFlow pede um código de 6 dígitos que muda a cada 30 segundos num aplicativo do seu celular
          (Google Authenticator, Microsoft Authenticator, Authy ou 1Password).
        </p>

        {!sit && !erro && <p className="muted">Carregando…</p>}

        {sit && passo === 'situacao' && (
          <>
            <p className={sit.ativo ? 'seg-ligada' : 'seg-desligada'}>
              {sit.ativo ? `Ligada. Códigos de recuperação sobrando: ${sit.codigos_restantes} de 8.` : 'Desligada.'}
            </p>
            <div className="seg-acoes">
              {sit.ativo ? (
                <>
                  <button type="button" className="botao secundario" onClick={() => recomecar('codigos-novos')}>
                    Gerar novos códigos de recuperação
                  </button>
                  <button type="button" className="botao secundario" onClick={() => recomecar('desligar')}>
                    Desligar
                  </button>
                </>
              ) : (
                <button type="button" className="botao" onClick={() => recomecar('senha')}>
                  Ligar a verificação em duas etapas
                </button>
              )}
            </div>
          </>
        )}

        {passo === 'senha' && (
          <form onSubmit={configurar}>
            <p>Para começar, confirme que é você.</p>
            {campoSenha}
            {erroMsg}
            <div className="seg-acoes">
              <button type="submit" className="botao" disabled={enviando || !senha}>Continuar</button>
              <button type="button" className="link" onClick={() => recomecar('situacao')}>Cancelar</button>
            </div>
          </form>
        )}

        {passo === 'qr' && cfg && (
          <form onSubmit={ativar}>
            <ol className="seg-passos">
              <li>Instale um aplicativo autenticador no celular (se ainda não tiver).</li>
              <li>No aplicativo, toque em <strong>+</strong> e em <strong>Ler código QR</strong>. Aponte para a imagem abaixo.</li>
              <li>Digite aqui o código de 6 dígitos que apareceu no aplicativo.</li>
            </ol>
            <img className="seg-qr" src={cfg.qr} alt="Código QR para o aplicativo autenticador" width={220} height={220} />
            <p className="muted pequeno">
              Não consegue ler? Digite esta chave no aplicativo: <code className="seg-chave">{cfg.segredo}</code>
            </p>
            {campoCodigo}
            {erroMsg}
            <div className="seg-acoes">
              <button type="submit" className="botao" disabled={enviando || codigo.trim().length < 6}>Ligar</button>
              <button type="button" className="link" onClick={() => recomecar('situacao')}>Cancelar</button>
            </div>
          </form>
        )}

        {passo === 'codigos' && (
          <div>
            <p className="aviso">
              <strong>Guarde estes códigos de recuperação agora.</strong> Eles aparecem só esta vez. Se perder o celular, cada
              código entra uma vez no lugar do código do aplicativo. Imprima ou anote num lugar seguro, longe do celular.
            </p>
            <ul className="seg-codigos">
              {codigos.map((c) => (
                <li key={c}>
                  <code>{c}</code>
                </li>
              ))}
            </ul>
            <p className="muted pequeno">Ligar a verificação encerrou as sessões abertas em outros aparelhos. Lá, entre de novo com o código.</p>
            <div className="seg-acoes">
              <button type="button" className="botao secundario" onClick={() => window.print()}>Imprimir</button>
              <button type="button" className="botao" onClick={() => { setCodigos([]); recomecar('situacao'); }}>Já guardei</button>
            </div>
          </div>
        )}

        {passo === 'codigos-novos' && (
          <form onSubmit={novosCodigos}>
            <p>Os códigos antigos param de valer. Digite o código do aplicativo para confirmar.</p>
            {campoCodigo}
            {erroMsg}
            <div className="seg-acoes">
              <button type="submit" className="botao" disabled={enviando || codigo.trim().length < 6}>Gerar códigos</button>
              <button type="button" className="link" onClick={() => recomecar('situacao')}>Cancelar</button>
            </div>
          </form>
        )}

        {passo === 'desligar' && (
          <form onSubmit={desligar}>
            <p>Sem a verificação, só a senha protege seus prontuários. Confirme com a senha e o código do aplicativo.</p>
            {campoSenha}
            {campoCodigo}
            {erroMsg}
            <div className="seg-acoes">
              <button type="submit" className="botao" disabled={enviando || !senha || codigo.trim().length < 6}>Desligar</button>
              <button type="button" className="link" onClick={() => recomecar('situacao')}>Cancelar</button>
            </div>
          </form>
        )}

        {passo === 'situacao' && erroMsg}
      </section>

      <p className="muted pequeno">
        Perdeu o celular e os códigos de recuperação? Fale com o suporte do DentFlow: depois de conferir que é você, desligamos a
        verificação para você entrar e ligar de novo.
      </p>
    </div>
  );
}
