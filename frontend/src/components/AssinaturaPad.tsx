import { useCallback, useEffect, useRef, useState } from 'react';

/** Traço mínimo (em px de tela) para contar como assinatura: evita um toque sem querer. */
const TRACO_MINIMO = 40;

/**
 * Área para assinar com o dedo, caneta ou mouse. Funciona em tablet e celular (Pointer Events,
 * sem rolar a página enquanto assina). Devolve um PNG em data URL, ou null se estiver vazia.
 */
export function AssinaturaPad({ onChange, rotulo = 'Assine aqui' }: { onChange: (png: string | null) => void; rotulo?: string }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const desenhando = useRef(false);
  const ultimo = useRef<{ x: number; y: number } | null>(null);
  const comprimento = useRef(0);
  const [vazio, setVazio] = useState(true);

  const ajustar = useCallback(() => {
    const c = canvasRef.current;
    if (!c) return;
    const escala = Math.min(window.devicePixelRatio || 1, 2);
    const { width, height } = c.getBoundingClientRect();
    if (!width || !height) return;
    c.width = Math.round(width * escala);
    c.height = Math.round(height * escala);
    const ctx = c.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(escala, 0, 0, escala, 0, 0);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.lineWidth = 2.4;
    ctx.strokeStyle = '#13233a';
  }, []);

  const limpar = useCallback(() => {
    ajustar(); // redimensionar zera o desenho
    comprimento.current = 0;
    setVazio(true);
    onChange(null);
  }, [ajustar, onChange]);

  useEffect(() => {
    ajustar();
    // Girar o tablet muda o tamanho: recomeça a assinatura (um traço esticado não vale).
    const aoGirar = () => limpar();
    window.addEventListener('orientationchange', aoGirar);
    return () => window.removeEventListener('orientationchange', aoGirar);
  }, [ajustar, limpar]);

  const ponto = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };

  const comecar = (e: React.PointerEvent<HTMLCanvasElement>) => {
    e.preventDefault();
    e.currentTarget.setPointerCapture?.(e.pointerId);
    desenhando.current = true;
    const p = ponto(e);
    ultimo.current = p;
    const ctx = e.currentTarget.getContext('2d');
    if (ctx) {
      ctx.beginPath();
      ctx.arc(p.x, p.y, 1.2, 0, Math.PI * 2);
      ctx.fillStyle = '#13233a';
      ctx.fill();
    }
  };

  const mover = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!desenhando.current || !ultimo.current) return;
    e.preventDefault();
    const ctx = e.currentTarget.getContext('2d');
    const p = ponto(e);
    if (ctx) {
      ctx.beginPath();
      ctx.moveTo(ultimo.current.x, ultimo.current.y);
      ctx.lineTo(p.x, p.y);
      ctx.stroke();
    }
    comprimento.current += Math.hypot(p.x - ultimo.current.x, p.y - ultimo.current.y);
    ultimo.current = p;
  };

  const terminar = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!desenhando.current) return;
    desenhando.current = false;
    ultimo.current = null;
    const valido = comprimento.current >= TRACO_MINIMO;
    setVazio(!valido);
    onChange(valido ? e.currentTarget.toDataURL('image/png') : null);
  };

  return (
    <div className="assinatura-pad">
      <div className="assinatura-area">
        <canvas
          ref={canvasRef}
          aria-label={rotulo}
          role="img"
          onPointerDown={comecar}
          onPointerMove={mover}
          onPointerUp={terminar}
          onPointerCancel={terminar}
          onPointerLeave={terminar}
        />
        <span className="assinatura-linha" aria-hidden="true">
          {vazio ? rotulo : ''}
        </span>
      </div>
      <button type="button" className="link pequeno" onClick={limpar}>
        Limpar e assinar de novo
      </button>
    </div>
  );
}
