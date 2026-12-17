import { useEffect, useState } from 'react';
import { quandoCompleto, urlDaAssinatura, type Assinatura } from '../lib/assinatura';

/** Imagem da assinatura (buscada com o token) e as evidências do registro. */
export function AssinaturaRegistrada({ a, compacta = false, onCarregada }: { a: Assinatura; compacta?: boolean; onCarregada?: () => void }) {
  const [url, setUrl] = useState<string | null>(null);
  const [falhou, setFalhou] = useState(false);

  useEffect(() => {
    let ativo = true;
    let criada: string | null = null;
    urlDaAssinatura(a.id)
      .then((u) => {
        criada = u;
        if (ativo) setUrl(u);
        else URL.revokeObjectURL(u);
      })
      .catch(() => {
        if (ativo) {
          setFalhou(true);
          onCarregada?.();
        }
      });
    return () => {
      ativo = false;
      if (criada) URL.revokeObjectURL(criada);
    };
  }, [a.id, onCarregada]);

  const quem = a.assinante === 'responsavel' ? `${a.nome_assinante} (responsável)` : a.nome_assinante;

  return (
    <figure className={`assinatura-registrada${compacta ? ' compacta' : ''}`}>
      <div className="assinatura-img">
        {url ? <img src={url} alt={`Assinatura de ${quem}`} onLoad={onCarregada} /> : falhou ? <span className="muted pequeno">Imagem indisponível</span> : null}
      </div>
      <figcaption>
        <strong>{quem}</strong>
        <span>Assinado em {quandoCompleto(a.assinado_em)}</span>
        {!compacta && (
          <>
            <span>Colhida por {a.registrado_por}{a.ip ? ` · IP ${a.ip}` : ''}</span>
            {a.aparelho && <span className="assinatura-aparelho">Aparelho: {a.aparelho}</span>}
            <span className="assinatura-hash">Código de verificação (SHA-256): {a.hash_conteudo}</span>
            <span className="assinatura-declaracao">“{a.declaracao}”</span>
          </>
        )}
        {!a.integro && (
          <span className="assinatura-alerta" role="alert">
            Atenção: o conteúdo atual não confere com o que foi assinado.
          </span>
        )}
      </figcaption>
    </figure>
  );
}
