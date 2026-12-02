import { useEffect, useState, useSyncExternalStore } from 'react';
import { APP_NOME } from '../lib/marca';
import { IconeAgenda, IconeFechar, IconeFinanceiro, IconeMenu, IconePacientes, IconeRecolher, IconeSair } from './icones';

export type Aba = 'agenda' | 'pacientes' | 'financeiro';

const ITENS: { id: Aba; rotulo: string; Icone: typeof IconeAgenda }[] = [
  { id: 'agenda', rotulo: 'Agenda', Icone: IconeAgenda },
  { id: 'pacientes', rotulo: 'Pacientes', Icone: IconePacientes },
  { id: 'financeiro', rotulo: 'Financeiro', Icone: IconeFinanceiro },
];

/**
 * Larguras (iguais às do CSS):
 * - largo (computador, tablet deitado): menu fixo ao lado, recolhível; a escolha fica salva.
 * - medio (tablet em pé): só ícones; o botão abre o menu inteiro por cima da tela.
 * - estreito (celular): barra embaixo; "Menu" abre o menu inteiro por cima.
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
function lerRecolhido(): boolean {
  try {
    return localStorage.getItem(CHAVE) === '1';
  } catch {
    return false;
  }
}
function salvarRecolhido(v: boolean) {
  try {
    localStorage.setItem(CHAVE, v ? '1' : '0');
  } catch {
    /* sem armazenamento: vale só nesta visita */
  }
}

const iniciais = (nome: string) =>
  nome
    .replace(/^(dra?\.?|dr\.?)\s+/i, '')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase())
    .join('');

interface Props {
  aba: Aba;
  onAba: (a: Aba) => void;
  nome: string;
  clinica: string;
  onSair: () => void;
}

export function MenuLateral({ aba, onAba, nome, clinica, onSair }: Props) {
  const modo = useModoTela();
  const [recolhidoPref, setRecolhidoPref] = useState(lerRecolhido);
  const [aberto, setAberto] = useState(false); // menu inteiro por cima (tablet em pé e celular)

  // Ao mudar de largura (girar o tablet), o menu sobreposto fecha.
  useEffect(() => setAberto(false), [modo]);

  useEffect(() => {
    if (!aberto) return;
    const tecla = (e: KeyboardEvent) => e.key === 'Escape' && setAberto(false);
    window.addEventListener('keydown', tecla);
    return () => window.removeEventListener('keydown', tecla);
  }, [aberto]);

  const sobreposto = modo !== 'largo' && aberto;
  const recolhido = modo === 'largo' ? recolhidoPref : modo === 'medio' && !aberto;

  const alternar = () => {
    if (modo === 'largo') {
      setRecolhidoPref((v) => {
        salvarRecolhido(!v);
        return !v;
      });
    } else {
      setAberto((v) => !v);
    }
  };

  const rotuloAlternar = sobreposto ? 'Fechar menu' : modo === 'estreito' ? 'Abrir menu' : recolhido ? 'Expandir menu' : 'Recolher menu';
  const iconeAlternar = sobreposto ? <IconeFechar /> : modo === 'estreito' ? <IconeMenu /> : <IconeRecolher expandir={recolhido} />;

  return (
    <div className="rail-lugar" data-modo={modo} data-recolhido={recolhido || undefined}>
      {sobreposto && <div className="rail-fundo" aria-hidden="true" onClick={() => setAberto(false)} />}
      <nav className="rail" aria-label="Menu principal" data-recolhido={recolhido || undefined} data-sobreposto={sobreposto || undefined}>
        <div className="rail-topo">
          <div className="marca">
            <span className="marca-dente" aria-hidden="true" />
            <span className="rail-rotulo">{APP_NOME}</span>
          </div>
          <button
            type="button"
            className="rail-alternar"
            aria-label={rotuloAlternar}
            aria-expanded={modo === 'largo' ? !recolhido : aberto}
            title={rotuloAlternar}
            onClick={alternar}
          >
            {iconeAlternar}
            <span className="rail-rotulo-alternar" aria-hidden="true">
              Menu
            </span>
          </button>
        </div>
        {ITENS.map(({ id, rotulo, Icone }) => (
          <button
            key={id}
            type="button"
            className="rail-item"
            aria-current={aba === id ? 'page' : undefined}
            title={recolhido ? rotulo : undefined}
            onClick={() => {
              onAba(id);
              setAberto(false);
            }}
          >
            <Icone />
            <span className="rail-rotulo">{rotulo}</span>
          </button>
        ))}
        <div className="rail-rodape">
          <span className="rail-quem" title={recolhido ? `${nome}, ${clinica}` : undefined}>
            <span className="rail-avatar" aria-hidden="true">
              {iniciais(nome)}
            </span>
            <span className="rail-rotulo rail-quem-texto">
              {nome}
              <small>{clinica}</small>
            </span>
          </span>
          <button type="button" className="rail-sair" title={recolhido ? 'Sair' : undefined} onClick={onSair}>
            <IconeSair tamanho={20} />
            <span className="rail-rotulo">Sair</span>
          </button>
        </div>
      </nav>
    </div>
  );
}
