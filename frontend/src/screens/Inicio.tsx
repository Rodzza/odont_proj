import { useEffect, useState } from 'react';
import { lerValor, taxaFaltas, tempo, type ValorMes } from '../lib/ajuda';
import { reais } from '../lib/dinheiro';
import { CONFIG, RESULTADO, fraseEvitar, planoPersonalizado, tom, type Destino, type Etapa, type Objetivo, type Perfil } from '../lib/onboarding';
import './onboarding.css';

const ABRIR: Record<Destino, string> = { agenda: 'Abrir agenda', pacientes: 'Ver pacientes', financeiro: 'Abrir financeiro' };
const PASSO_CONFIG: Record<(typeof CONFIG)[number], string> = {
  agenda: 'Colocar a primeira consulta na agenda',
  equipe: 'Dizer quem faz parte da equipe',
  lembretes: 'Confirmar a primeira consulta pelo WhatsApp',
};

/** O número do mês que mostra se o objetivo escolhido está acontecendo. */
function numero(objetivo: Objetivo, v: ValorMes): { valor: string; texto: string } {
  switch (objetivo) {
    case 'faltas': {
      const t = taxaFaltas(v);
      return t === null
        ? { valor: '0', texto: 'consultas neste mês. A taxa de faltas aparece aqui assim que a agenda andar.' }
        : { valor: `${t}%`, texto: `de faltas neste mês (${v.faltas} de ${v.consultas} ${v.consultas === 1 ? 'consulta' : 'consultas'}). Confirmar na véspera é o que mais derruba esse número.` };
    }
    case 'financeiro':
      return { valor: reais(v.recebido), texto: `recebidos neste mês em ${v.pagamentos} ${v.pagamentos === 1 ? 'pagamento' : 'pagamentos'}.` };
    case 'whatsapp':
      return { valor: `${v.confirmadas}`, texto: `consultas confirmadas neste mês. Cerca de ${tempo(v.minutos_poupados)} poupados.` };
    default:
      return { valor: `${v.consultas}`, texto: `consultas na agenda neste mês, ${v.confirmadas} confirmadas.` };
  }
}

const saudacao = () => {
  const h = new Date().getHours();
  return h < 12 ? 'Bom dia' : h < 18 ? 'Boa tarde' : 'Boa noite';
};

/** Tela inicial montada com as respostas do onboarding: o plano da clínica, o número que importa e o que falta configurar. */
export function Inicio({ perfil, nome, irPara, retomar }: {
  perfil: Perfil; nome: string; irPara: (d: Destino) => void; retomar: (e: Etapa) => void;
}) {
  const [valor, setValor] = useState<ValorMes | null>(null);
  useEffect(() => {
    lerValor().then(setValor).catch(() => setValor(null));
  }, []);

  const r = perfil.respostas;
  if (!r.objetivo) return null;
  const t = tom(r.papel);
  const passos = planoPersonalizado(r);
  const falta = CONFIG.filter((c) => !perfil.config_feita.includes(c));
  const n = valor && typeof valor.mes === 'string' ? numero(r.objetivo, valor) : null;
  const ate = perfil.teste_ate ? new Date(perfil.teste_ate).toLocaleDateString('pt-BR', { day: 'numeric', month: 'long' }) : null;
  const naRecepcao = r.papel === 'gerente';

  return (
    <div className="inicio">
      <header className="inicio-topo">
        <h1>{saudacao()}, {nome.split(' ').slice(0, 2).join(' ')}</h1>
        <p>
          {naRecepcao ? 'O plano da clínica' : 'O seu plano'} para {RESULTADO[r.objetivo].quer}.
        </p>
        {ate && <span className="inicio-selo">Teste grátis até {ate}</span>}
      </header>

      {n && (
        <section className="inicio-numero" aria-label="Resultado do mês">
          <strong>{n.valor}</strong>
          <span>{n.texto}</span>
        </section>
      )}

      {falta.length > 0 && (
        <section className="inicio-config" aria-label="Terminar de configurar">
          <h2>Faltam {falta.length} {falta.length === 1 ? 'passo' : 'passos'} para {t.clinica} funcionar no DentFlow</h2>
          <ul>
            {CONFIG.map((c) => (
              <li key={c}>
                {perfil.config_feita.includes(c) ? (
                  <span className="feito">{PASSO_CONFIG[c]}</span>
                ) : (
                  <button type="button" className="link" onClick={() => retomar(c)}>{PASSO_CONFIG[c]}</button>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}

      <section>
        <h2>Seu plano, passo a passo</h2>
        <ol className="ob-plano">
          {passos.map((p, i) => (
            <li key={p.id}>
              <span className="ob-plano-num" aria-hidden="true">{i + 1}</span>
              <div>
                <strong>{p.titulo}</strong>
                <p>{p.texto}</p>
              </div>
              <button type="button" className="botao secundario" onClick={() => irPara(p.destino)}>{ABRIR[p.destino]}</button>
            </li>
          ))}
        </ol>
      </section>

      {fraseEvitar(r) && <p className="ob-evitar">{fraseEvitar(r)}</p>}

      <button type="button" className="link" onClick={() => retomar('resumo')}>Mudar minhas respostas</button>
    </div>
  );
}
