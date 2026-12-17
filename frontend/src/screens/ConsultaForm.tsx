import { useEffect, useState, type FormEvent } from 'react';
import { api, type Consulta, type ConsultaIn, type PacienteResumo, type Procedimento, type ValorConsulta } from '../lib/api';
import { usePermissaoFinanceiro } from '../lib/permissoes';
import { lerReais, paraCampo, reais } from '../lib/dinheiro';
import { procDaTabela } from '../lib/gestao';
import { telefone } from '../lib/formato';

const DURACOES = [15, 30, 45, 60, 90, 120];
const PROCEDIMENTOS = ['Avaliação', 'Limpeza', 'Restauração', 'Canal', 'Extração', 'Clareamento', 'Manutenção de aparelho', 'Retorno'];

interface Props {
  consulta?: Consulta;
  inicio?: string;
  pacienteFixo?: PacienteResumo;
  onFechar: () => void;
  onSalvo: (c: Consulta) => void;
}

export function ConsultaForm({ consulta, inicio, pacienteFixo, onFechar, onSalvo }: Props) {
  const ini = consulta?.inicio ?? inicio ?? '';
  const [paciente, setPaciente] = useState<{ id: number; nome: string } | null>(
    consulta ? { id: consulta.paciente_id, nome: consulta.paciente_nome } : pacienteFixo ?? null,
  );
  const [busca, setBusca] = useState('');
  const [opcoes, setOpcoes] = useState<PacienteResumo[]>([]);
  const [data, setData] = useState(ini.slice(0, 10));
  const [horaIni, setHoraIni] = useState(ini.slice(11, 16) || '09:00');
  const [duracao, setDuracao] = useState(consulta?.duracao_min ?? 30);
  const [procedimento, setProcedimento] = useState(consulta?.procedimento ?? '');
  const [observacoes, setObservacoes] = useState(consulta?.observacoes ?? '');
  const [procs, setProcs] = useState<Procedimento[]>([]);
  const [valorAtual, setValorAtual] = useState<ValorConsulta | null>(null);
  const [valor, setValor] = useState('');
  const podeValor = usePermissaoFinanceiro().pode; // secretária sem autorização: marca a consulta, não mexe no valor
  const [erro, setErro] = useState('');
  const [salvando, setSalvando] = useState(false);
  // Consulta já criada nesta tela: se o valor falhar, tentar de novo não cria outra consulta.
  const [criada, setCriada] = useState<Consulta | null>(null);

  useEffect(() => {
    void api<Procedimento[]>('/procedimentos')
      .then(setProcs)
      .catch(() => setProcs([]));
    if (consulta)
      void api<ValorConsulta>(`/consultas/${consulta.id}/valor`)
        .then((v) => {
          setValorAtual(v);
          if (v.origem === 'definido') setValor(paraCampo(v.valor));
        })
        .catch(() => setValorAtual(null));
  }, [consulta]);

  const daTabela = procDaTabela(procedimento, procs);
  const valorDigitado = valor.trim() ? lerReais(valor) : null;
  const dicaValor =
    valorAtual?.pago_em
      ? `Pago em ${valorAtual.pago_em.split('-').reverse().join('/')}.`
      : valorAtual?.origem === 'orcamento' && !valor.trim()
        ? 'Paciente com orçamento aprovado: já entra pelas parcelas.'
        : daTabela?.valor
          ? `Em branco, usa a tabela: ${reais(daTabela.valor)}.`
          : 'Quanto esta consulta vai render. Use 0 se já está pago num orçamento.';

  useEffect(() => {
    if (paciente || busca.trim().length < 2) {
      setOpcoes([]);
      return;
    }
    const t = setTimeout(() => {
      void api<PacienteResumo[]>(`/pacientes?busca=${encodeURIComponent(busca.trim())}&limite=8`)
        .then(setOpcoes)
        .catch(() => setOpcoes([]));
    }, 250);
    return () => clearTimeout(t);
  }, [busca, paciente]);

  const salvar = async (e: FormEvent) => {
    e.preventDefault();
    if (!paciente) return setErro('Escolha o paciente.');
    if (valor.trim() && valorDigitado === null) return setErro('Valor da consulta inválido.');
    setErro('');
    setSalvando(true);
    const corpo: ConsultaIn = {
      paciente_id: paciente.id,
      inicio: `${data}T${horaIni}`,
      duracao_min: duracao,
      procedimento: procedimento.trim() || null,
      status: consulta?.status ?? 'agendada',
      observacoes: observacoes.trim() || null,
    };
    try {
      const existente = consulta ?? criada;
      const salva = await api<Consulta>(existente ? `/consultas/${existente.id}` : '/consultas', { method: existente ? 'PUT' : 'POST', body: corpo });
      if (!existente) setCriada(salva);
      const definido = valorAtual?.origem === 'definido';
      const procMudou = definido && (daTabela?.id ?? null) !== valorAtual?.procedimento_id;
      const mudou = valorDigitado !== null && (!definido || valorAtual.valor !== valorDigitado || procMudou);
      if (podeValor && !valorAtual?.pago_em) {
        if (mudou) {
          await api(`/consultas/${salva.id}/valor`, { method: 'PUT', body: { valor: valorDigitado, procedimento_id: daTabela?.id ?? null } });
        } else if (valorDigitado === null && definido) {
          await api(`/consultas/${salva.id}/valor/limpar`, { method: 'POST' }); // campo vazio = volta para a tabela
        }
      }
      onSalvo(salva);
    } catch (err) {
      setErro((err as Error).message);
      setSalvando(false);
    }
  };

  return (
    <div className="painel-fundo" onClick={onFechar}>
      <form className="painel" role="dialog" aria-label={consulta ? 'Editar consulta' : 'Marcar consulta'} onSubmit={salvar} onClick={(e) => e.stopPropagation()}>
        <header className="painel-topo">
          <h2>{consulta ? 'Editar consulta' : 'Marcar consulta'}</h2>
          <button type="button" className="fechar" aria-label="Fechar" onClick={onFechar}>
            ×
          </button>
        </header>

        <div className="campo">
          <span>Paciente</span>
          {paciente ? (
            <div className="escolhido">
              <strong>{paciente.nome}</strong>
              {!consulta && !pacienteFixo && (
                <button type="button" className="link" onClick={() => setPaciente(null)}>
                  Trocar
                </button>
              )}
            </div>
          ) : (
            <>
              <input autoFocus placeholder="Digite o nome, CPF ou telefone" aria-label="Buscar paciente" value={busca} onChange={(e) => setBusca(e.target.value)} />
              {opcoes.length > 0 && (
                <ul className="opcoes" role="listbox">
                  {opcoes.map((p) => (
                    <li key={p.id}>
                      <button type="button" role="option" aria-selected={false} onClick={() => setPaciente(p)}>
                        {p.nome}
                        <small>{telefone(p.telefone)}</small>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
              {busca.trim().length >= 2 && opcoes.length === 0 && <small className="muted">Nenhum paciente com esse nome. Cadastre em Pacientes.</small>}
            </>
          )}
        </div>

        <div className="duas">
          <label className="campo">
            <span>Dia</span>
            <input type="date" required value={data} onChange={(e) => setData(e.target.value)} />
          </label>
          <label className="campo">
            <span>Horário</span>
            <input type="time" required step={300} value={horaIni} onChange={(e) => setHoraIni(e.target.value)} />
          </label>
        </div>

        <div className="campo">
          <span>Duração</span>
          <div className="chips" role="group" aria-label="Duração">
            {DURACOES.map((d) => (
              <button key={d} type="button" className="chip" aria-pressed={duracao === d} onClick={() => setDuracao(d)}>
                {d < 60 ? `${d} min` : `${d / 60} h${d % 60 ? ' 30' : ''}`}
              </button>
            ))}
          </div>
        </div>

        <label className="campo">
          <span>Procedimento</span>
          <input list="procedimentos" value={procedimento} maxLength={160} onChange={(e) => setProcedimento(e.target.value)} placeholder="Ex.: Limpeza" />
          <datalist id="procedimentos">
            {[...new Set([...PROCEDIMENTOS, ...procs.filter((p) => p.ativo).map((p) => p.nome)])].map((p) => (
              <option key={p} value={p} />
            ))}
          </datalist>
        </label>

        <label className="campo">
          <span>Valor da consulta (R$)</span>
          <input
            inputMode="decimal"
            value={valor}
            disabled={!!valorAtual?.pago_em || !podeValor}
            placeholder={daTabela?.valor ? paraCampo(daTabela.valor) : '0,00'}
            onChange={(e) => setValor(e.target.value)}
          />
          <small className="muted">{podeValor ? dicaValor : 'Alterar o valor precisa de autorização do dentista.'}</small>
        </label>

        <label className="campo">
          <span>Observações</span>
          <textarea rows={3} maxLength={5000} value={observacoes} onChange={(e) => setObservacoes(e.target.value)} />
        </label>

        {erro && (
          <p className="erro" role="alert">
            {erro}
          </p>
        )}
        <button type="submit" className="botao" disabled={salvando}>
          {salvando ? 'Salvando…' : consulta ? 'Salvar alterações' : 'Marcar consulta'}
        </button>
      </form>
    </div>
  );
}
