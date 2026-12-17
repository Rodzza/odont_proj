import { useState, type FormEvent, type ReactNode } from 'react';
import { api } from '../lib/api';
import { DECLARACAO, type Assinatura, type Documento } from '../lib/assinatura';
import { AssinaturaPad } from './AssinaturaPad';

interface Props {
  documento: Documento;
  /** Rota que grava a assinatura: /evolucoes/{id}/assinatura ou /termos/{id}/assinatura */
  caminho: string;
  titulo: string;
  paciente: { nome: string; responsavel: string | null };
  onAssinado: (a: Assinatura) => void;
  onFechar: () => void;
  /** O que o paciente está assinando (texto da evolução ou do termo). */
  children: ReactNode;
}

/**
 * Painel para o paciente assinar na tela (vire o tablet/celular para ele). Mostra o documento,
 * a declaração que ele confirma, quem assina (o próprio ou o responsável) e a área de assinatura.
 */
export function ColherAssinatura({ documento, caminho, titulo, paciente, onAssinado, onFechar, children }: Props) {
  const [assinante, setAssinante] = useState<'paciente' | 'responsavel'>('paciente');
  const [nome, setNome] = useState(paciente.nome);
  const [confirmo, setConfirmo] = useState(false);
  const [png, setPng] = useState<string | null>(null);
  const [erro, setErro] = useState('');
  const [enviando, setEnviando] = useState(false);

  const trocar = (quem: 'paciente' | 'responsavel') => {
    setAssinante(quem);
    setNome(quem === 'paciente' ? paciente.nome : paciente.responsavel ?? '');
  };

  const enviar = async (e: FormEvent) => {
    e.preventDefault();
    if (!png) return;
    setErro('');
    setEnviando(true);
    try {
      onAssinado(await api<Assinatura>(caminho, { method: 'POST', body: { imagem: png, assinante, nome_assinante: nome, confirmo } }));
    } catch (err) {
      setErro((err as Error).message);
      setEnviando(false);
    }
  };

  return (
    <div className="painel-fundo" onClick={onFechar}>
      <form className="painel painel--largo colher-assinatura" role="dialog" aria-label={titulo} onSubmit={enviar} onClick={(e) => e.stopPropagation()}>
        <header className="painel-topo">
          <h2>{titulo}</h2>
          <button type="button" className="fechar" aria-label="Fechar" onClick={onFechar}>
            ×
          </button>
        </header>

        <div className="assinar-documento">{children}</div>

        <fieldset className="assinar-quem">
          <legend>Quem assina</legend>
          <div className="status-escolha">
            <button type="button" className="chip" aria-pressed={assinante === 'paciente'} onClick={() => trocar('paciente')}>
              O paciente
            </button>
            <button type="button" className="chip" aria-pressed={assinante === 'responsavel'} onClick={() => trocar('responsavel')}>
              Responsável legal
            </button>
          </div>
          <label className="campo">
            <span>{assinante === 'paciente' ? 'Nome do paciente' : 'Nome do responsável'}</span>
            <input required minLength={2} maxLength={160} value={nome} onChange={(e) => setNome(e.target.value)} autoComplete="off" />
          </label>
        </fieldset>

        <label className="assinar-declaracao">
          <input type="checkbox" checked={confirmo} onChange={(e) => setConfirmo(e.target.checked)} />
          <span>{DECLARACAO[documento]}</span>
        </label>

        <AssinaturaPad onChange={setPng} rotulo={`Assinatura de ${nome || 'quem assina'}`} />

        {erro && (
          <p className="erro" role="alert">
            {erro}
          </p>
        )}
        <button type="submit" className="botao largo" disabled={!png || !confirmo || nome.trim().length < 2 || enviando}>
          {enviando ? 'Registrando…' : 'Confirmar assinatura'}
        </button>
        <p className="muted pequeno">
          Fica registrado com data e hora, o aparelho e quem colheu. Depois de assinado, o documento não pode ser alterado. Imprima e arquive a via assinada.
        </p>
      </form>
    </div>
  );
}
