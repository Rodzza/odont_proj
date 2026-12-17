import { useEffect, useState } from 'react';

/**
 * Para faixas que rolam de lado (abas do prontuário): marca no elemento se há mais
 * conteúdo à esquerda/direita (o CSS esmaece a borda) e traz o item ativo para a vista.
 * Devolve um ref de função, que funciona mesmo se a faixa aparecer depois do carregamento.
 */
export function useRolagemHorizontal<T extends HTMLElement>(ativo: unknown) {
  const [el, setEl] = useState<T | null>(null);

  useEffect(() => {
    if (!el) return;
    const medir = () => {
      const max = el.scrollWidth - el.clientWidth;
      el.toggleAttribute('data-mais-esquerda', el.scrollLeft > 2);
      el.toggleAttribute('data-mais-direita', el.scrollLeft < max - 2);
    };
    medir();
    el.addEventListener('scroll', medir, { passive: true });
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(medir) : null;
    ro?.observe(el);
    return () => {
      el.removeEventListener('scroll', medir);
      ro?.disconnect();
    };
  }, [el]);

  useEffect(() => {
    const atual = el?.querySelector<HTMLElement>('[aria-selected="true"]');
    if (!el || !atual) return;
    // Rola só a faixa (scrollIntoView rolaria a página inteira também).
    const esq = atual.getBoundingClientRect().left - el.getBoundingClientRect().left + el.scrollLeft;
    const alvo = esq < el.scrollLeft ? esq - 24 : esq + atual.offsetWidth > el.scrollLeft + el.clientWidth ? esq + atual.offsetWidth - el.clientWidth + 24 : null;
    if (alvo !== null) el.scrollTo?.({ left: alvo, behavior: 'smooth' });
  }, [el, ativo]);

  return setEl;
}
