import { useCallback, useEffect, useState } from 'react';
import { api, lerSessao } from './api';

export const AVISO_SEM_PERMISSAO = 'Você pode ver o financeiro e lembrar o paciente, mas alterar valores precisa de autorização do dentista.';

/**
 * Pode gravar valores no financeiro? Dentista sempre; secretária só se o dentista liberou
 * (o servidor confere de novo em cada rota). `alterar` muda a liberação (só o dentista consegue).
 */
export function usePermissaoFinanceiro() {
  const secretaria = lerSessao()?.papel === 'secretaria';
  const [liberado, setLiberado] = useState<boolean | null>(null);
  useEffect(() => {
    api<{ altera_financeiro: boolean }>('/permissoes/secretaria')
      .then((p) => setLiberado(p.altera_financeiro))
      .catch(() => setLiberado(false));
  }, []);
  const alterar = useCallback(async (altera_financeiro: boolean) => {
    const p = await api<{ altera_financeiro: boolean }>('/permissoes/secretaria', { method: 'PUT', body: { altera_financeiro } });
    setLiberado(p.altera_financeiro);
  }, []);
  return { secretaria, liberado, pode: !secretaria || liberado === true, alterar };
}
