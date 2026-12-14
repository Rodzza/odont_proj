/**
 * Consentimento de cookies e tecnologias parecidas (LGPD).
 *
 * O DentFlow NÃO usa cookies próprios, Analytics, Pixel ou outro rastreador. Guarda no navegador:
 * - essencial (sempre): a sessão de login (sessionStorage, some ao fechar a aba) e esta escolha.
 * - preferências (opcional): menu recolhido e visão do odontograma. Sem aceite, valem só até fechar a aba.
 * - estatísticas/marketing (opcional): nenhum hoje. Se um dia entrar um script assim, ele PRECISA ser
 *   registrado com `registrarOpcional` e só carrega depois do aceite (nunca direto no index.html).
 */
export type Categoria = 'preferencias' | 'estatisticas';

export interface Escolha {
  versao: string;
  em: string; // ISO
  preferencias: boolean;
  estatisticas: boolean;
}

const CHAVE = 'dentflow.consentimento';
// Suba a versão quando mudar o que é coletado: o banner volta a aparecer para todo mundo.
export const VERSAO_COOKIES = '2026-12-14';
const EVENTO = 'dentflow:consentimento';
const ABRIR = 'dentflow:abrir-cookies';

/** Chaves de preferência que só ficam guardadas de forma permanente com o aceite. */
export const CHAVES_PREFERENCIA = ['dentflow.menuRecolhido', 'odonto.visao'];

export function lerEscolha(): Escolha | null {
  try {
    const s = localStorage.getItem(CHAVE);
    const e = s ? (JSON.parse(s) as Escolha) : null;
    return e && e.versao === VERSAO_COOKIES ? e : null;
  } catch {
    return null;
  }
}

export const pode = (c: Categoria): boolean => !!lerEscolha()?.[c];

interface Opcional {
  categoria: Categoria;
  nome: string;
  carregar: () => void;
  carregado?: boolean;
}
const opcionais: Opcional[] = [];

/** Registra um script não essencial. Só roda depois do aceite da categoria. */
export function registrarOpcional(categoria: Categoria, nome: string, carregar: () => void) {
  opcionais.push({ categoria, nome, carregar });
  ativarOpcionais();
}

/** Carrega o que já foi aceito (e só isso). Devolve os nomes carregados agora. */
export function ativarOpcionais(): string[] {
  const feitos: string[] = [];
  for (const o of opcionais) {
    if (!o.carregado && pode(o.categoria)) {
      o.carregado = true;
      o.carregar();
      feitos.push(o.nome);
    }
  }
  return feitos;
}

/** Só para os testes. */
export const _limparOpcionais = () => opcionais.splice(0, opcionais.length);

export function salvarEscolha(p: { preferencias: boolean; estatisticas: boolean }): Escolha {
  const e: Escolha = { versao: VERSAO_COOKIES, em: new Date().toISOString(), ...p };
  try {
    localStorage.setItem(CHAVE, JSON.stringify(e));
    if (!p.preferencias) {
      // Recusou: o que estava guardado de forma permanente vira só desta aba.
      for (const k of CHAVES_PREFERENCIA) {
        const v = localStorage.getItem(k);
        if (v !== null) sessionStorage.setItem(k, v);
        localStorage.removeItem(k);
      }
    }
  } catch {
    /* sem armazenamento: a escolha vale só nesta visita */
  }
  ativarOpcionais();
  window.dispatchEvent(new CustomEvent(EVENTO, { detail: e }));
  return e;
}

export const aceitarTudo = () => salvarEscolha({ preferencias: true, estatisticas: true });
export const recusarOpcionais = () => salvarEscolha({ preferencias: false, estatisticas: false });

/** Reabre o banner (link "Preferências de cookies" do rodapé). */
export const abrirPreferenciasCookies = () => window.dispatchEvent(new Event(ABRIR));
export function aoAbrirPreferencias(f: () => void): () => void {
  window.addEventListener(ABRIR, f);
  return () => window.removeEventListener(ABRIR, f);
}

/** Preferência de tela: permanente só com aceite; sem aceite, vale até fechar a aba. */
export function lerPreferencia(chave: string): string | null {
  try {
    return (pode('preferencias') ? localStorage.getItem(chave) : null) ?? sessionStorage.getItem(chave);
  } catch {
    return null;
  }
}

export function salvarPreferencia(chave: string, valor: string) {
  try {
    if (pode('preferencias')) {
      localStorage.setItem(chave, valor);
      sessionStorage.removeItem(chave);
    } else {
      sessionStorage.setItem(chave, valor);
    }
  } catch {
    /* sem armazenamento: vale só na memória */
  }
}
