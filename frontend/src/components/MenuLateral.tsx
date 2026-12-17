import { useEffect, useState, useSyncExternalStore, type ComponentType } from 'react';
import { lerPreferencia, salvarPreferencia } from '../lib/consentimento';
import { BotaoUpgrade } from './Upgrade';
import { IconeFechar, IconeMenu, IconeRecolher, IconeSair } from './icones';

export interface ItemMenu<A extends string> {
  id: A;
  rotulo: string;
  Icone: ComponentType;
  /** Aparece na barra de baixo do celular (os outros ficam dentro de "Menu"). */
  celular?: boolean;
}

/**
 * Como o menu se comporta em cada largura (valores iguais aos do CSS):
 * - largo (computador, tablet deitado): ao lado, com botão para recolher só nos ícones; a escolha fica salva.
 * - medio (tablet em pé): só ícones; o botão abre o menu inteiro por cima da tela.
 * - estreito (celular): barra embaixo com os itens principais + "Menu", que abre o menu inteiro.
 */
type Modo = 'largo' | 'medio' | 'estreito';
const MQ_LARGO = '(min-width: 1100px)';
const MQ_ESTREITO = '(max-width: 760px)';

function lerModo(): Modo {
  if (typeof window === 'undefined' || !window.matchMedia) return 'largo';
  if (window.matchMedia(MQ_LARGO).matches) return 'largo';
  if (window.matchMedia(MQ_ESTREITO).matches) return 'estreito';
  return 'medio';
}
function assinarModo(aviso: () => void) {
  if (typeof window === 'undefined' || !window.matchMedia) return () => {};
  const mqs = [window.matchMedia(MQ_LARGO), window.matchMedia(MQ_ESTREITO)];
  mqs.forEach((m) => m.addEventListener('change', aviso));
  return () => mqs.forEach((m) => m.removeEventListener('change', aviso));
}
const useModoTela = () => useSyncExternalStore(assinarModo, lerModo, () => 'largo' as Modo);

const CHAVE = 'dentflow.menuRecolhido';
// Preferência de tela: guardada de vez só com o aceite de cookies de preferência (lib/consentimento).
const lerRecolhido = (): boolean => lerPreferencia(CHAVE) === '1';
const salvarRecolhido = (v: boolean) => salvarPreferencia(CHAVE, v ? '1' : '0');

/** "Dra. Ana Beatriz Carvalho" -> "AC" */
const iniciais = (nome: string) => {
  const partes = nome.replace(/^(dra?|dr)\.?\s+/i, '').split(/\s+/).filter(Boolean);
  const [a, b] = [partes[0], partes.length > 1 ? partes[partes.length - 1] : undefined];
  return `${a?.[0] ?? ''}${b?.[0] ?? ''}`.toUpperCase();
};

interface Props<A extends string> {
  itens: ItemMenu<A>[];
  aba: A;
  aoEscolher: (a: A) => void;
  nome: string;
  clinica: string;
  aoSair: () => void;
  /** Mostra o botão "Fazer upgrade" (só para quem não está no plano de cima). */
  aoUpgrade?: () => void;
  marca: string;
  /** Endereço local da logo da clínica (quando enviada na criação da conta). */
  logo?: string;
}

export function MenuLateral<A extends string>({ itens, aba, aoEscolher, nome, clinica, aoSair, aoUpgrade, marca, logo }: Props<A>) {
  const modo = useModoTela();
  const [recolhidoPref, setRecolhidoPref] = useState(lerRecolhido);
  const [aberto, setAberto] = useState(false); // menu inteiro por cima (tablet em pé e celular)

  // Ao mudar de largura (girar o tablet), o menu sobreposto fecha.
  useEffect(() => {
    setAberto(false);
  }, [modo]);
  useEffect(() => {
    if (!aberto) return;
    const tecla = (e: KeyboardEvent) => e.key === 'Escape' && setAberto(false);
    window.addEventListener('keydown', tecla);
    return () => window.removeEventListener('keydown', tecla);
  }, [aberto]);

  const sobreposto = modo !== 'largo' && aberto;
  const recolhido = modo === 'largo' ? recolhidoPref : modo === 'medio' && !aberto;
  const barra = modo === 'estreito' && !aberto; // barra de baixo do celular

  const alternar = () => {
    if (modo === 'largo') {
      setRecolhidoPref((v) => {
        salvarRecolhido(!v);
        return !v;
      });
    } else setAberto((v) => !v);
  };
  const rotuloAlternar = sobreposto ? 'Fechar menu' : modo === 'estreito' ? 'Abrir menu' : recolhido ? 'Expandir menu' : 'Recolher menu';
  const escolher = (a: A) => {
    aoEscolher(a);
    setAberto(false);
  };
  // No celular, o item de "Menu" fica marcado quando a tela atual não está na barra.
  const atualNaBarra = itens.some((i) => i.id === aba && i.celular);

  return (
    <div className="rail-lugar" data-modo={modo} data-recolhido={recolhido || undefined}>
      {sobreposto && <div className="rail-fundo" aria-hidden="true" onClick={() => setAberto(false)} />}
      <nav
        className="rail"
        aria-label="Menu principal"
        data-recolhido={recolhido || undefined}
        data-sobreposto={sobreposto || undefined}
        data-barra={barra || undefined}
      >
        <div className="rail-topo">
          <div className="marca">
            <span className="marca-dente" aria-hidden="true" />
            <span className="rail-rotulo">{marca}</span>
          </div>
          <button
            type="button"
            className="rail-alternar"
            aria-label={rotuloAlternar}
            aria-expanded={modo === 'largo' ? !recolhido : aberto}
            aria-current={barra && !atualNaBarra ? 'page' : undefined}
            title={rotuloAlternar}
            onClick={alternar}
          >
            {sobreposto ? <IconeFechar /> : modo === 'estreito' ? <IconeMenu /> : <IconeRecolher expandir={recolhido} />}
            <span className="rail-rotulo-alternar" aria-hidden="true">
              Menu
            </span>
          </button>
        </div>
        {itens.map(({ id, rotulo, Icone, celular }) => (
          <button
            key={id}
            type="button"
            className="rail-item"
            data-tour={id}
            data-so-menu={celular ? undefined : true}
            aria-current={aba === id ? 'page' : undefined}
            title={recolhido ? rotulo : undefined}
            onClick={() => escolher(id)}
          >
            <Icone />
            <span className="rail-rotulo">{rotulo}</span>
          </button>
        ))}
        {aoUpgrade && <BotaoUpgrade recolhido={recolhido} onClick={() => { aoUpgrade(); setAberto(false); }} />}
        <div className="rail-rodape">
          <div className="rail-quem" title={recolhido ? `${nome} · ${clinica}` : undefined}>
            <span className={`rail-avatar${logo ? ' com-logo' : ''}`} aria-hidden="true">{logo ? <img src={logo} alt="" /> : iniciais(nome)}</span>
            <span className="rail-rotulo rail-quem-texto">
              <strong title={nome}>{nome}</strong>
              <small title={clinica}>{clinica}</small>
            </span>
          </div>
          <button type="button" className="rail-item rail-sair" title={recolhido ? 'Sair' : undefined} onClick={aoSair}>
            <IconeSair />
            <span className="rail-rotulo">Sair</span>
          </button>
        </div>
      </nav>
    </div>
  );
}
