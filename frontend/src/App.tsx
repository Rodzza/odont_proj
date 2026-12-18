import { useCallback, useEffect, useState } from 'react';
import { AuraCarregando } from './components/AuraCarregando';
import { BannerCookies } from './components/BannerCookies';
import { ProtecaoTela } from './components/ProtecaoTela';
import { Rodape } from './components/Rodape';
import { Tour } from './components/Tour';
import { MenuLateral, type ItemMenu } from './components/MenuLateral';
import { DicaUpgrade } from './components/Upgrade';
import { IconeAgenda, IconeAjuda, IconeFinanceiro, IconeInicio, IconePacientes, IconePlano, IconeSeguranca } from './components/icones';
import { marcarTourVisto, passosDoTour } from './lib/ajuda';
import { api, lerLogo, lerSessao, quandoSessaoExpirar, salvarSessao, type Sessao } from './lib/api';
import { lerPerfil, salvarPerfil, type Etapa, type Perfil } from './lib/onboarding';
import { avisoDoPlano, mostraUpgrade, temRecurso, usePlano, type MeuPlano, type Recurso } from './lib/plano';
import { Agenda } from './screens/Agenda';
import { CriarConta } from './screens/CriarConta';
import { Ajuda } from './screens/Ajuda';
import { Financeiro } from './screens/Financeiro';
import { Inicio } from './screens/Inicio';
import { paginaDoEndereco, type PaginaLegal } from './lib/legal';
import { Legal } from './screens/Legal';
import { Login } from './screens/Login';
import { Onboarding } from './screens/Onboarding';
import { Pacientes } from './screens/Pacientes';
import { Assistente } from './screens/Secretaria';
import { Plano } from './screens/Plano';
import { Seguranca } from './screens/Seguranca';

export const APP_NOME = 'DentFlow';

type Aba = 'inicio' | 'agenda' | 'pacientes' | 'financeiro' | 'plano' | 'ajuda' | 'secretaria' | 'seguranca';

/** Itens do menu. No celular, Plano e Ajuda ficam dentro de "Menu" para a barra de baixo não apertar. */
function itensMenu(comInicio: boolean, comIA: boolean): ItemMenu<Aba>[] {
  const itens: ItemMenu<Aba>[] = [
    { id: 'inicio', rotulo: 'Início', Icone: IconeInicio, celular: true },
    { id: 'agenda', rotulo: 'Agenda', Icone: IconeAgenda, celular: true },
    { id: 'pacientes', rotulo: 'Pacientes', Icone: IconePacientes, celular: true },
    { id: 'financeiro', rotulo: 'Financeiro', Icone: IconeFinanceiro, celular: true },
    // Assistente (secretária com IA): recurso do plano Clínica.
    ...(comIA ? [{ id: 'secretaria' as const, rotulo: 'Assistente', Icone: IconeSecretaria }] : []),
    { id: 'plano', rotulo: 'Plano', Icone: IconePlano },
    { id: 'seguranca', rotulo: 'Segurança', Icone: IconeSeguranca },
    { id: 'ajuda', rotulo: 'Ajuda', Icone: IconeAjuda },
  ];
  return comInicio ? itens : itens.filter((i) => i.id !== 'inicio');
}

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

/** Logo da clínica (armazenamento privado: vem pela API com o token, nunca por link público). */
function useLogo(): string | undefined {
  const [url, setUrl] = useState<string>();
  useEffect(() => {
    let local = '';
    let vivo = true;
    lerLogo()
      .then((u) => {
        local = u ?? '';
        if (vivo) setUrl(u ?? undefined);
        else if (u) URL.revokeObjectURL(u);
      })
      .catch(() => {});
    return () => {
      vivo = false;
      if (local) URL.revokeObjectURL(local);
    };
  }, []);
  return url;
}

/** Aviso de cookies por cima de qualquer tela (com ou sem login). */
export function App() {
  return (
    <>
      <Telas />
      <BannerCookies />
    </>
  );
}

/** Páginas legais (/#privacidade, /#termos, /#cookies, /#faq): abrem com ou sem login. */
function usePaginaLegal(): [PaginaLegal | null, () => void] {
  const [pagina, setPagina] = useState(() => paginaDoEndereco(window.location.hash));
  useEffect(() => {
    const ver = () => setPagina(paginaDoEndereco(window.location.hash));
    window.addEventListener('hashchange', ver);
    return () => window.removeEventListener('hashchange', ver);
  }, []);
  const fechar = () => {
    window.history.replaceState(null, '', window.location.pathname + window.location.search);
    setPagina(null);
  };
  return [pagina, fechar];
}

function Telas() {
  const [legal, fecharLegal] = usePaginaLegal();
  const [sessao, setSessao] = useState<Sessao | null>(lerSessao);
  const [retorno] = useState(lerRetorno);
  const [aba, setAba] = useState<Aba>(retorno === null ? 'agenda' : 'plano');
  const [aviso, setAviso] = useState('');
  // Link direto para a tela de cadastro (site, anúncio, WhatsApp): .../#criar-conta
  const [criando, setCriando] = useState(() => window.location.hash === '#criar-conta');
  const irParaCadastro = (sim: boolean) => {
    setCriando(sim);
    window.history.replaceState(null, '', sim ? '#criar-conta' : window.location.pathname + window.location.search);
  };

  useEffect(() => {
    quandoSessaoExpirar(() => {
      setSessao(null);
      setAviso('Sua sessão expirou. Entre de novo.');
    });
  }, []);

  if (legal) return <Legal pagina={legal} aoVoltar={fecharLegal} />;

  if (!sessao && criando) {
    return (
      <CriarConta
        aoVoltar={() => irParaCadastro(false)}
        aoCriar={(s) => {
          // Conta nova não tem perfil: o Logado abre o onboarding guiado.
          salvarSessao(s);
          irParaCadastro(false);
          setSessao(s);
          setAviso('');
        }}
      />
    );
  }

  if (!sessao) {
    return (
      <Login
        aoCriarConta={() => irParaCadastro(true)}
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
  const logo = useLogo();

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
  // Ficha aberta a partir do Assistente (busca entre pacientes). Trocar de menu volta para a lista.
  const [fichaAberta, setFichaAberta] = useState<number | null>(null);
  const abrirFicha = (id: number) => {
    setFichaAberta(id);
    setAba('pacientes');
  };
  const escolher = (a: Aba) => {
    setFichaAberta(null);
    setAba(a);
  };
  // Saiu de Pacientes por qualquer caminho (menu, Início, convite de plano): a próxima visita abre a lista.
  useEffect(() => {
    if (aba !== 'pacientes') setFichaAberta(null);
  }, [aba]);
  const upgrade = mostraUpgrade(plano);
  const [dicasFechadas, setDicasFechadas] = useState<Recurso[]>([]);
  const dica = DICA[aba];
  const mostraDica = dica && !temRecurso(plano, dica) && !dicasFechadas.includes(dica);

  // A animação continua a do login até o consultório abrir e some esmaecendo por cima da tela.
  const aura = <AuraCarregando ativo={perfil === undefined} mensagem="Abrindo seu consultório…" />;
  return (
    <>
      {perfil !== undefined && conteudo()}
      {aura}
    </>
  );

  function conteudo() {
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
        <MenuLateral
          marca={APP_NOME}
          itens={itensMenu(!!perfil?.concluido, temRecurso(plano, 'ia'))}
          aba={aba}
          aoEscolher={escolher}
          nome={sessao.nome}
          clinica={sessao.clinica}
          aoSair={sair}
          aoUpgrade={upgrade ? () => setAba('plano') : undefined}
          logo={logo}
        />
        <main className="conteudo">
          {faixa && aba !== 'plano' && <FaixaPlano texto={faixa} plano={plano} irPara={() => setAba('plano')} />}
          {mostraDica && (
            <DicaUpgrade recurso={dica} aoVerPlanos={() => setAba('plano')} aoFechar={() => setDicasFechadas((d) => [...d, dica])} />
          )}
          <ProtecaoTela chave={aba}>
          {aba === 'inicio' && perfil?.concluido && <Inicio perfil={perfil} nome={sessao.nome} irPara={setAba} retomar={retomar} />}
          {aba === 'agenda' && <Agenda clinica={sessao.clinica} />}
          {aba === 'pacientes' && <Pacientes key={fichaAberta ?? 'lista'} secretaria={sessao.papel === 'secretaria'} ia={temRecurso(plano, 'ia')} fichaInicial={fichaAberta} />}
          {aba === 'financeiro' && <Financeiro clinica={sessao.clinica} painel={temRecurso(plano, 'painel_financeiro')} materiais={temRecurso(plano, 'materiais')} />}
          {aba === 'secretaria' && temRecurso(plano, 'ia') && <Assistente secretaria={sessao.papel === 'secretaria'} aoAbrirPaciente={abrirFicha} />}
          {aba === 'plano' && <Plano plano={plano} aoMudar={recarregar} retorno={retorno} secretaria={sessao.papel === 'secretaria'} />}
          {aba === 'seguranca' && <Seguranca />}
          {aba === 'ajuda' && <Ajuda plano={plano} aoRever={() => setTour(true)} aoVerPlanos={() => setAba('plano')} />}
          </ProtecaoTela>
          <Rodape compacto />
        </main>
        {tour && <Tour passos={passosDoTour(upgrade)} aoTerminar={fimDoTour} />}
      </div>
    );
  }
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
function IconeSecretaria() {
  return (
    <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
      <path d="M4 5.5h16v10H9l-5 4v-14Z" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />
      <path d="M12 8l.9 1.9 1.9.9-1.9.9L12 13.6l-.9-1.9-1.9-.9 1.9-.9L12 8Z" fill="currentColor" />
    </svg>
  );
}
