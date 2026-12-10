import { useEffect, useState } from 'react';
import { lerValor, taxaFaltas, tempo, type ValorMes } from '../lib/ajuda';
import { reais } from '../lib/dinheiro';

const nomeMes = (aaaamm: string) => {
  const [a, m] = aaaamm.split('-').map(Number);
  return new Date(a, m - 1, 1).toLocaleDateString('pt-BR', { month: 'long' });
};

/** "O que o DentFlow fez pelo seu consultório em dezembro": deixa o valor do sistema à vista. */
export function ValorDoMes() {
  const [v, setV] = useState<ValorMes | null>(null);
  useEffect(() => {
    lerValor().then(setV).catch(() => setV(null));
  }, []);
  if (!v || typeof v.mes !== 'string' || (v.consultas === 0 && v.pagamentos === 0 && v.pacientes_novos === 0)) return null;
  const faltas = taxaFaltas(v);

  return (
    <section className="valor-mes" aria-label="Resumo do mês">
      <h2>O DentFlow no seu consultório em {nomeMes(v.mes)}</h2>
      <ul>
        <li>
          <strong>{v.consultas}</strong> consultas organizadas, <strong>{v.confirmadas}</strong> confirmadas
        </li>
        {faltas !== null && (
          <li>
            <strong>{faltas}%</strong> de faltas ({v.faltas}). Confirmar na véspera é o que mais reduz esse número.
          </li>
        )}
        {v.pacientes_novos > 0 && (
          <li>
            <strong>{v.pacientes_novos}</strong> {v.pacientes_novos === 1 ? 'paciente novo' : 'pacientes novos'}
          </li>
        )}
        {v.pagamentos > 0 && (
          <li>
            <strong>{reais(v.recebido)}</strong> recebidos e registrados ({v.pagamentos} {v.pagamentos === 1 ? 'pagamento' : 'pagamentos'})
          </li>
        )}
        {v.orcamentos_aprovados > 0 && (
          <li>
            <strong>{reais(v.valor_aprovado)}</strong> em orçamentos aprovados ({v.orcamentos_aprovados})
          </li>
        )}
        {v.minutos_poupados > 0 && (
          <li>
            Cerca de <strong>{tempo(v.minutos_poupados)}</strong> poupadas em agenda de papel, planilha e contas
            <small className="muted"> (estimativa: 4 min por consulta, 3 por pagamento, 5 por orçamento)</small>
          </li>
        )}
      </ul>
    </section>
  );
}
