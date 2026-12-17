import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { api } from '../lib/api';
import { OCLUSAO, SAUDE } from '../lib/anamnese';

// Mesma estrutura do prontuário odontológico padrão em papel: identificação complementar,
// anamnese médica, problemas de saúde, odontológica, oclusão, atividade física, declaração
// e exame físico / condições dentárias. A evolução do tratamento fica em Tratamentos → Evolução.

export type Resposta = 'sim' | 'nao' | 'nao_sei';

export interface AnamneseDados {
  numero_prontuario: string | null;
  rg: string | null;
  rg_orgao: string | null;
  sexo: 'M' | 'F' | null;
  naturalidade: string | null;
  nacionalidade: string | null;
  estado_civil: string | null;
  profissao: string | null;
  celular: string | null;
  endereco_profissional: string | null;
  indicado_por: string | null;
  convenio: string | null;
  convenio_inscricao: string | null;

  toma_medicamento: Resposta | null;
  medicamentos: string | null;
  tem_alergia: Resposta | null;
  alergias: string | null;
  pressao: 'normal' | 'alta' | 'baixa' | 'controlada' | null;
  problema_coracao: string | null;
  falta_de_ar: Resposta | null;
  diabetes: Resposta | null;
  sangramento_excessivo: boolean | null;
  cicatrizacao_complicada: Resposta | null;
  fez_cirurgia: Resposta | null;
  cirurgias: string | null;
  gestante: Resposta | null;
  gestante_semanas: number | null;
  saude: Record<string, Resposta>;
  disturbio_pressao_qual: string | null;
  doenca_dermatologica_qual: string | null;
  doencas: string[];
  outras_doencas: string | null;

  queixa_principal: string | null;
  reacao_anestesia: Resposta | null;
  reacao_anestesia_qual: string | null;
  ultimo_tratamento: string | null;
  dor_dentes_gengiva: Resposta | null;
  gengiva_sangra: 'sim' | 'nao' | 'durante_higiene' | 'as_vezes' | null;
  gosto_ruim_boca_seca: Resposta | null;
  escovacoes_dia: number | null;
  fio_dental: 'diariamente' | 'as_vezes' | 'nao_usa' | null;
  dor_estalo_maxilar: Resposta | null;
  range_dentes: Resposta | null;
  ferida_face_labios: Resposta | null;
  fumante: Resposta | null;
  fumo_quantidade: string | null;
  oclusao: Record<string, Resposta>;

  atividade_fisica: Resposta | null;
  atividade_qual: string | null;
  atividade_frequencia: '1x' | '2x' | '3x' | '4x' | '5x' | null;
  atividade_duracao: '30min_1h' | '1h_2h' | 'mais_2h' | null;
  altura_cm: number | null;
  peso_kg: number | null;

  declaracao_confirmada: boolean | null;

  estado_geral: string | null;
  frequencia_cardiaca: number | null;
  pressao_arterial: string | null;
  condicoes_pre_data: string | null;
  condicoes_pre: string | null;
  condicoes_pos_data: string | null;
  condicoes_pos: string | null;
  observacoes: string | null;

  atualizado_em?: string | null;
  alertas?: string[];
}

type Opcao<T extends string | boolean> = readonly [T, string];

const SN: Opcao<Resposta>[] = [
  ['sim', 'Sim'],
  ['nao', 'Não'],
];
const SNS: Opcao<Resposta>[] = [...SN, ['nao_sei', 'Não sei']];

// Condições que o app já marcava antes e que não estão na ficha padrão
const OUTRAS: [string, string][] = [
  ['hipertensao', 'Hipertensão'],
  ['cardiopatia', 'Cardiopatia'],
  ['disturbio_coagulacao', 'Distúrbio de coagulação'],
  ['osteoporose', 'Osteoporose'],
  ['ansiedade', 'Ansiedade'],
];

function Escolha<T extends string | boolean>({
  rotulo,
  valor,
  opcoes,
  onChange,
}: {
  rotulo: string;
  valor: T | null | undefined;
  opcoes: readonly Opcao<T>[];
  onChange: (v: T | null) => void;
}) {
  return (
    <div className="simnao" role="radiogroup" aria-label={rotulo}>
      <span>{rotulo}</span>
      {opcoes.map(([v, r]) => (
        <button key={String(v)} type="button" role="radio" aria-checked={valor === v} className="chip" onClick={() => onChange(valor === v ? null : v)}>
          {r}
        </button>
      ))}
    </div>
  );
}

function Secao({ titulo, children, aberta = true }: { titulo: string; children: ReactNode; aberta?: boolean }) {
  return (
    <details className="anam-secao" open={aberta}>
      <summary>{titulo}</summary>
      <div className="anam-corpo">{children}</div>
    </details>
  );
}

export function Anamnese({ pacienteId, onSalvo }: { pacienteId: number; onSalvo: (a: AnamneseDados) => void }) {
  const [a, setA] = useState<AnamneseDados | null>(null);
  const [erro, setErro] = useState('');
  const [msg, setMsg] = useState('');
  const [salvando, setSalvando] = useState(false);

  useEffect(() => {
    api<AnamneseDados>(`/pacientes/${pacienteId}/anamnese`).then(setA).catch((e: Error) => setErro(e.message));
  }, [pacienteId]);

  if (erro && !a) return <p className="erro">{erro}</p>;
  if (!a) return <p className="muted">Carregando…</p>;

  const muda = <K extends keyof AnamneseDados>(k: K, v: AnamneseDados[K]) => setA({ ...a, [k]: v });

  const texto = (k: keyof AnamneseDados) => ({
    value: (a[k] as string | null) ?? '',
    onChange: (e: { target: { value: string } }) => setA({ ...a, [k]: e.target.value || null }),
  });

  const numero = (k: keyof AnamneseDados) => ({
    type: 'number',
    inputMode: 'decimal' as const,
    value: (a[k] as number | null) ?? '',
    onChange: (e: { target: { value: string } }) => setA({ ...a, [k]: e.target.value === '' ? null : Number(e.target.value) }),
  });

  const escolha = <K extends keyof AnamneseDados>(k: K, rotulo: string, opcoes: readonly Opcao<string>[] = SNS) => (
    <Escolha rotulo={rotulo} valor={a[k] as string | null} opcoes={opcoes} onChange={(v) => muda(k, v as AnamneseDados[K])} />
  );

  const mapa = (campo: 'saude' | 'oclusao', id: string, rotulo: string) => (
    <Escolha
      key={id}
      rotulo={rotulo}
      valor={a[campo][id] ?? null}
      opcoes={SNS}
      onChange={(v) => {
        const novo = { ...a[campo] };
        if (v) novo[id] = v;
        else delete novo[id];
        setA({ ...a, [campo]: novo });
      }}
    />
  );

  const salvar = async (e: FormEvent) => {
    e.preventDefault();
    setSalvando(true);
    setErro('');
    setMsg('');
    try {
      const corpo: Partial<AnamneseDados> = { ...a };
      delete corpo.atualizado_em;
      delete corpo.alertas;
      const novo = await api<AnamneseDados>(`/pacientes/${pacienteId}/anamnese`, { method: 'PUT', body: corpo });
      setA(novo);
      onSalvo(novo);
      setMsg('Anamnese salva.');
    } catch (err) {
      setErro((err as Error).message);
    }
    setSalvando(false);
  };

  return (
    <form className="anamnese" onSubmit={salvar}>
      {a.atualizado_em && <p className="muted pequeno">Atualizada em {new Date(a.atualizado_em).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}</p>}

      <Secao titulo="Informações do paciente" aberta={false}>
        <p className="muted pequeno">Nome, CPF, nascimento, telefone, e-mail e endereço ficam na aba Dados.</p>
        <div className="anam-grade">
          <label className="campo"><span>Prontuário nº</span><input maxLength={30} {...texto('numero_prontuario')} /></label>
          <label className="campo"><span>RG nº</span><input maxLength={30} {...texto('rg')} /></label>
          <label className="campo"><span>Órgão expedidor</span><input maxLength={30} {...texto('rg_orgao')} /></label>
          <label className="campo"><span>Naturalidade</span><input maxLength={80} {...texto('naturalidade')} /></label>
          <label className="campo"><span>Nacionalidade</span><input maxLength={80} {...texto('nacionalidade')} /></label>
          <label className="campo"><span>Estado civil</span><input maxLength={40} {...texto('estado_civil')} /></label>
          <label className="campo"><span>Profissão</span><input maxLength={80} {...texto('profissao')} /></label>
          <label className="campo"><span>Celular</span><input maxLength={30} inputMode="tel" {...texto('celular')} /></label>
          <label className="campo"><span>Indicado por</span><input maxLength={160} {...texto('indicado_por')} /></label>
          <label className="campo"><span>Convênio</span><input maxLength={80} {...texto('convenio')} /></label>
          <label className="campo"><span>Nº de inscrição</span><input maxLength={40} {...texto('convenio_inscricao')} /></label>
        </div>
        {escolha('sexo', 'Sexo', [['M', 'M'], ['F', 'F']])}
        <label className="campo"><span>Endereço profissional</span><input maxLength={255} {...texto('endereco_profissional')} /></label>
      </Secao>

      <Secao titulo="Anamnese">
        {escolha('toma_medicamento', 'Está tomando algum medicamento?', SN)}
        <label className="campo"><span>Quais medicamentos?</span><input maxLength={1000} {...texto('medicamentos')} /></label>
        {escolha('tem_alergia', 'Tem algum tipo de alergia?')}
        <label className="campo"><span>Qual alergia?</span><input maxLength={1000} placeholder="Medicamentos, látex, anestésicos…" {...texto('alergias')} /></label>
        {escolha('pressao', 'Sua pressão é', [['normal', 'Normal'], ['alta', 'Alta'], ['baixa', 'Baixa'], ['controlada', 'Controlada com medicamento']])}
        <label className="campo"><span>Tem ou teve algum problema de coração?</span><input maxLength={500} {...texto('problema_coracao')} /></label>
        {escolha('falta_de_ar', 'Sente falta de ar com frequência?', SN)}
        {escolha('diabetes', 'Tem diabetes?')}
        <Escolha rotulo="Quando se corta, o sangramento é" valor={a.sangramento_excessivo} opcoes={[[false, 'Normal'], [true, 'Excessivo']]} onChange={(v) => muda('sangramento_excessivo', v)} />
        {escolha('cicatrizacao_complicada', 'Sua cicatrização é', [['nao', 'Normal'], ['sim', 'Complicada']])}
        {escolha('fez_cirurgia', 'Já fez alguma cirurgia?', SN)}
        {a.fez_cirurgia === 'sim' && <label className="campo"><span>Quais cirurgias?</span><input maxLength={500} {...texto('cirurgias')} /></label>}
        {escolha('gestante', 'Gestante?')}
        {a.gestante === 'sim' && <label className="campo curto"><span>Semanas</span><input min={0} max={45} {...numero('gestante_semanas')} /></label>}
      </Secao>

      <Secao titulo="Problemas de saúde que já teve">
        {SAUDE.map(([id, r]) => (
          <div key={id}>
            {mapa('saude', id, r)}
            {id === 'disturbio_pressao' && a.saude.disturbio_pressao === 'sim' && (
              <label className="campo"><span>Qual?</span><input maxLength={300} placeholder="Ataque cardíaco, hipertensão, hipotensão, arteriosclerose, prolapso da válvula mitral, infarto, doenças congênitas" {...texto('disturbio_pressao_qual')} /></label>
            )}
            {id === 'doenca_dermatologica' && a.saude.doenca_dermatologica === 'sim' && (
              <label className="campo"><span>Qual?</span><input maxLength={300} placeholder="Lúpus eritematoso, outras…" {...texto('doenca_dermatologica_qual')} /></label>
            )}
          </div>
        ))}
        <fieldset className="campo doencas">
          <legend>Outras condições</legend>
          {OUTRAS.map(([id, rotulo]) => (
            <label key={id} className="alternar">
              <input
                type="checkbox"
                checked={a.doencas.includes(id)}
                onChange={(e) => muda('doencas', e.target.checked ? [...a.doencas, id] : a.doencas.filter((d) => d !== id))}
              />
              {rotulo}
            </label>
          ))}
        </fieldset>
        <label className="campo"><span>Outras (descreva)</span><input maxLength={1000} {...texto('outras_doencas')} /></label>
      </Secao>

      <Secao titulo="Odontológica">
        <label className="campo"><span>Queixa principal</span><textarea rows={3} maxLength={1000} {...texto('queixa_principal')} /></label>
        {escolha('reacao_anestesia', 'Já teve alguma reação com anestesia dental?', SN)}
        {a.reacao_anestesia === 'sim' && <label className="campo"><span>Qual reação?</span><input maxLength={300} {...texto('reacao_anestesia_qual')} /></label>}
        <label className="campo"><span>Quando foi seu último tratamento dentário?</span><input maxLength={200} {...texto('ultimo_tratamento')} /></label>
        {escolha('dor_dentes_gengiva', 'Tem sentido alguma dor nos dentes ou na gengiva?', SN)}
        {escolha('gengiva_sangra', 'Sua gengiva sangra?', [['sim', 'Sim'], ['nao', 'Não'], ['durante_higiene', 'Durante a higiene'], ['as_vezes', 'Às vezes']])}
        {escolha('gosto_ruim_boca_seca', 'Tem sentido gosto ruim na boca ou boca seca?', SN)}
        <label className="campo curto"><span>Quantas vezes escova os dentes por dia?</span><input min={0} max={20} {...numero('escovacoes_dia')} /></label>
        {escolha('fio_dental', 'Usa fio dental?', [['diariamente', 'Diariamente'], ['as_vezes', 'Às vezes'], ['nao_usa', 'Não usa']])}
        {escolha('dor_estalo_maxilar', 'Sente dores ou estalos no maxilar ou no ouvido?', SN)}
        {escolha('range_dentes', 'Range os dentes de dia ou de noite?', SN)}
        {escolha('ferida_face_labios', 'Já teve alguma ferida ou bolha na face ou nos lábios?', SN)}
        {escolha('fumante', 'Fuma?', SN)}
        {a.fumante === 'sim' && <label className="campo curto"><span>Quantidade</span><input maxLength={80} {...texto('fumo_quantidade')} /></label>}
      </Secao>

      <Secao titulo="Oclusão">{OCLUSAO.map(([id, r]) => mapa('oclusao', id, r))}</Secao>

      <Secao titulo="Atividade física">
        {escolha('atividade_fisica', 'Pratica alguma atividade física?', SN)}
        {a.atividade_fisica === 'sim' && (
          <>
            <label className="campo"><span>Qual?</span><input maxLength={120} {...texto('atividade_qual')} /></label>
            {escolha('atividade_frequencia', 'Qual a frequência?', [['1x', '1x/sem'], ['2x', '2x/sem'], ['3x', '3x/sem'], ['4x', '4x/sem'], ['5x', '5x/sem']])}
            {escolha('atividade_duracao', 'Quanto tempo de atividade?', [['30min_1h', '30 min a 1 h/dia'], ['1h_2h', '1 h a 2 h/dia'], ['mais_2h', 'Mais de 2 h/dia']])}
          </>
        )}
        <div className="anam-grade">
          <label className="campo"><span>Altura (cm)</span><input min={30} max={250} {...numero('altura_cm')} /></label>
          <label className="campo"><span>Peso (kg)</span><input min={1} max={400} step="0.1" {...numero('peso_kg')} /></label>
        </div>
        <label className="alternar anam-declaracao">
          <input type="checkbox" checked={!!a.declaracao_confirmada} onChange={(e) => muda('declaracao_confirmada', e.target.checked || null)} />
          O paciente (ou responsável) declarou que as informações acima são verdadeiras
        </label>
      </Secao>

      <Secao titulo="Exame físico e condições dentárias">
        <div className="anam-grade">
          <label className="campo"><span>Estado geral</span><input maxLength={200} {...texto('estado_geral')} /></label>
          <label className="campo"><span>FC (bpm)</span><input min={20} max={250} {...numero('frequencia_cardiaca')} /></label>
          <label className="campo"><span>PA em repouso</span><input maxLength={20} placeholder="12/8" {...texto('pressao_arterial')} /></label>
        </div>
        <p className="muted pequeno">a: faces restauradas ou exodontias; b: material utilizado ou cárie; c: canais tratados, radiografias ou outras observações.</p>
        <label className="campo curto"><span>Condições pré-tratamento: data</span><input type="date" {...texto('condicoes_pre_data')} /></label>
        <label className="campo"><span>Observações pré-tratamento</span><textarea rows={4} maxLength={5000} {...texto('condicoes_pre')} /></label>
        <label className="campo curto"><span>Condições pós-tratamento: data</span><input type="date" {...texto('condicoes_pos_data')} /></label>
        <label className="campo"><span>Observações pós-tratamento</span><textarea rows={4} maxLength={5000} {...texto('condicoes_pos')} /></label>
        <label className="campo"><span>Observações gerais</span><textarea rows={3} maxLength={3000} {...texto('observacoes')} /></label>
        <p className="muted pequeno">A evolução do tratamento (data, procedimento e intercorrências) é registrada em Tratamentos → Evolução.</p>
      </Secao>

      <div className="anam-salvar">
        {erro && (
          <p className="erro" role="alert">
            {erro}
          </p>
        )}
        {msg && <p role="status" className="ok">{msg}</p>}
        <button type="submit" className="botao" disabled={salvando}>
          {salvando ? 'Salvando…' : 'Salvar anamnese'}
        </button>
      </div>
    </form>
  );
}
