/** Desenho anatômico dos dentes no gráfico do periodontograma (contornos próprios, em mm a partir da JCE).
 *  `y(mm)` converte milímetros (positivo = apical, negativo = coronal) em coordenada da tela. */
import { ehSuperior } from './odontograma';

export interface Desenho {
  coroa: string;
  raizes: string[];
  implante: boolean;
}

interface Forma {
  tipo: 'incisivo' | 'canino' | 'premolar' | 'molar';
  largura: number; // largura máxima da coroa (unidades da tela; o dente ocupa 66)
  coroa: number; // altura da coroa em mm
  raiz: number; // comprimento da raiz em mm
  raizes: number;
}

export function forma(n: number): Forma {
  const d = n % 10;
  const sup = ehSuperior(n);
  if (d <= 2) {
    const largura = sup ? (d === 1 ? 42 : 34) : d === 1 ? 28 : 30;
    return { tipo: 'incisivo', largura, coroa: sup && d === 1 ? 10.5 : 9, raiz: sup ? 13 : 12.5, raizes: 1 };
  }
  if (d === 3) return { tipo: 'canino', largura: sup ? 38 : 34, coroa: 10, raiz: sup ? 17 : 16, raizes: 1 };
  if (d <= 5) return { tipo: 'premolar', largura: sup ? 36 : 35, coroa: 8.5, raiz: 14, raizes: sup && d === 4 ? 2 : 1 };
  return { tipo: 'molar', largura: d === 8 ? 48 : sup ? 54 : 56, coroa: 7.5, raiz: d === 8 ? 11 : 12.5, raizes: sup ? 3 : 2 };
}

const f = (v: number) => Math.round(v * 10) / 10;

/** Contorno da borda oclusal/incisal, da esquerda para a direita. */
function borda(t: Forma['tipo'], cx: number, hm: number, y: (mm: number) => number, h: number): string {
  const ombro = (s: number) => `${f(cx + s * hm * 0.9)} ${f(y(-h * 0.88))}`;
  if (t === 'incisivo') return `Q${f(cx - hm * 0.85)} ${f(y(-h))} ${f(cx - hm * 0.55)} ${f(y(-h))} L${f(cx + hm * 0.55)} ${f(y(-h))} Q${f(cx + hm * 0.85)} ${f(y(-h))} ${ombro(1)}`;
  if (t === 'canino') return `Q${f(cx - hm * 0.45)} ${f(y(-h * 0.98))} ${f(cx)} ${f(y(-h - 1))} Q${f(cx + hm * 0.45)} ${f(y(-h * 0.98))} ${ombro(1)}`;
  if (t === 'premolar') return `Q${f(cx - hm * 0.5)} ${f(y(-h * 1.02))} ${f(cx)} ${f(y(-h - 0.5))} Q${f(cx + hm * 0.5)} ${f(y(-h * 1.02))} ${ombro(1)}`;
  // molar: duas cúspides e o sulco entre elas
  return (
    `Q${f(cx - hm * 0.75)} ${f(y(-h - 0.4))} ${f(cx - hm * 0.45)} ${f(y(-h - 0.4))} ` +
    `Q${f(cx - hm * 0.15)} ${f(y(-h - 0.3))} ${f(cx)} ${f(y(-h + 0.6))} ` +
    `Q${f(cx + hm * 0.15)} ${f(y(-h - 0.3))} ${f(cx + hm * 0.45)} ${f(y(-h - 0.4))} ` +
    `Q${f(cx + hm * 0.75)} ${f(y(-h - 0.4))} ${ombro(1)}`
  );
}

/** Dente `n` centrado em `cx`. Superior com raiz para cima porque `y` já inverte o sentido. */
export function desenhoDente(n: number, cx: number, y: (mm: number) => number, implante = false): Desenho {
  const fo = forma(n);
  const hm = fo.largura / 2;
  const hn = hm * (fo.tipo === 'molar' ? 0.8 : 0.7); // colo mais estreito que a coroa
  const h = fo.coroa;
  const coroa =
    `M${f(cx - hn)} ${f(y(0))} ` +
    `C${f(cx - hm)} ${f(y(-h * 0.15))} ${f(cx - hm)} ${f(y(-h * 0.55))} ${f(cx - hm * 0.9)} ${f(y(-h * 0.88))} ` +
    borda(fo.tipo, cx, hm, y, h) +
    ` C${f(cx + hm)} ${f(y(-h * 0.55))} ${f(cx + hm)} ${f(y(-h * 0.15))} ${f(cx + hn)} ${f(y(0))} Z`;

  if (implante) {
    const r = Math.min(hn, 9);
    const L = 11;
    let corpo = `M${f(cx - r)} ${f(y(0))} L${f(cx - r * 0.8)} ${f(y(L))} Q${f(cx)} ${f(y(L + 1))} ${f(cx + r * 0.8)} ${f(y(L))} L${f(cx + r)} ${f(y(0))} Z`;
    for (let mm = 1.5; mm < L; mm += 1.5) corpo += ` M${f(cx - r * (1 - mm / 55))} ${f(y(mm))} L${f(cx + r * (1 - mm / 55))} ${f(y(mm + 0.6))}`;
    return { coroa, raizes: [corpo], implante: true };
  }

  const raizes: string[] = [];
  const k = fo.raizes;
  const passo = (2 * hn) / k;
  // Molar superior: a raiz do meio (palatina) vem primeiro para ficar atrás das vestibulares.
  const ordem = k === 3 ? [1, 0, 2] : Array.from({ length: k }, (_, i) => i);
  for (const i of ordem) {
    // Raízes de dentes multirradiculares se sobrepõem no colo (tronco radicular), como no dente real.
    const centro = cx - hn + (i + 0.5) * passo;
    const meiaLarg = k > 1 ? Math.min(hn, passo * 0.8) : hn;
    const a = Math.max(cx - hn, centro - meiaLarg);
    const b = Math.min(cx + hn, centro + meiaLarg);
    const meio = (a + b) / 2;
    const L = fo.raiz * (k === 3 && i === 1 ? 1.05 : 1) - (k > 1 && i !== 1 ? 0.5 : 0);
    const abre = k > 1 ? (i - (k - 1) / 2) * 5 : 0;
    const ponta = meio + abre;
    const larg = Math.max(3, (b - a) * 0.32);
    raizes.push(
      `M${f(a)} ${f(y(0))} C${f(a + abre * 0.2)} ${f(y(L * 0.6))} ${f(ponta - larg)} ${f(y(L * 0.95))} ${f(ponta)} ${f(y(L))} ` +
        `C${f(ponta + larg)} ${f(y(L * 0.95))} ${f(b + abre * 0.2)} ${f(y(L * 0.6))} ${f(b)} ${f(y(0))} Z`,
    );
  }
  return { coroa, raizes, implante: false };
}
