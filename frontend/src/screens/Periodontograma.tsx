import { useCallback, useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { api } from '../lib/api';
import { desenhoDente } from '../lib/dentePerio';
import { ehSuperior } from '../lib/odontograma';
import {
  INFERIOR,
  ROMANO,
  SUPERIOR,
  comDente,
  comSitio,
  deveAvancar,
  furcasDe,
  lerMm,
  nic,
  proximoGrau,
  resumo,
  sitiosNaTela,
  type Dentes,
  type Exame,
  type Lado,
  type ResumoPerio,
  type Sitio,
  type SitioPerio,
} from '../lib/periodontograma';

const dataBR = (iso: string) => new Date(`${iso}T12:00:00`).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric' });
const num = (v: number | null) => (v == null ? '–' : v.toLocaleString('pt-BR', { maximumFractionDigits: 1 }));
const hoje = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

/** Passa o foco para o próximo campo da mesma linha (pula dentes ausentes). */
function focarProximo(atual: HTMLInputElement) {
  const campos = Array.from(atual.closest('tr')?.querySelectorAll<HTMLInputElement>('input:not(:disabled)') ?? []);
  const i = campos.indexOf(atual);
  const prox = campos[i + 1];
  if (prox) {
    prox.focus();
    prox.select();
  } else atual.blur();
}

/** Campo de milímetros: aceita "-" enquanto digita e avança sozinho quando o número está completo. */
function CampoMm({ valor, rotulo, negativo, desativado, classe, onMudar }: {
  valor: number | null | undefined;
  rotulo: string;
  negativo: boolean;
  desativado: boolean;
  classe?: string;
  onMudar: (v: number | null) => void;
}) {
  const [texto, setTexto] = useState(valor == null ? '' : String(valor));
  const focado = useRef(false);
  useEffect(() => {
    if (!focado.current) setTexto(valor == null ? '' : String(valor));
  }, [valor]);

  const tecla = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      focarProximo(e.currentTarget);
    }
  };

  return (
    <input
      className={`perio-mm ${classe ?? ''}`}
      inputMode={negativo ? 'text' : 'numeric'}
      aria-label={rotulo}
      value={texto}
      disabled={desativado}
      maxLength={3}
      onFocus={(e) => {
        focado.current = true;
        e.target.select();
      }}
      onBlur={() => {
        focado.current = false;
        const v = lerMm(texto, negativo);
        if (v === undefined) setTexto(valor == null ? '' : String(valor)); // inválido: volta ao que estava
      }}
      onKeyDown={tecla}
      onChange={(e) => {
        const t = e.target.value.replace(',', '').replace(/[^\d-]/g, '');
        setTexto(t);
        const v = lerMm(t, negativo);
        if (v !== undefined) onMudar(v);
        if (v != null && deveAvancar(t)) focarProximo(e.target);
      }}
    />
  );
}

const W = 66; // largura de um dente no gráfico (3 sítios de 22)
const K = 5; // unidades por mm

/** Gráfico da face: dentes desenhados (coroa e raízes) sobre a grade em mm, linha da JCE, margem gengival e fundo da bolsa.
 *  Raiz para cima na arcada superior. */
function Grafico({ dentes, numeros, lado }: { dentes: Dentes; numeros: number[]; lado: Lado }) {
  const sup = ehSuperior(numeros[0]!);
  const altura = 154; // 18 mm de raiz + 11,5 mm de coroa
  const jce = sup ? 93 : 60.5;
  const y = (mm: number) => (sup ? jce - mm * K : jce + mm * K);
  const margem: { x: number; y: number }[][] = [];
  const fundo: { x: number; y: number }[][] = [];
  let atualM: { x: number; y: number }[] = [];
  let atualF: { x: number; y: number }[] = [];
  const fecha = () => {
    if (atualM.length) {
      margem.push(atualM);
      fundo.push(atualF);
    }
    atualM = [];
    atualF = [];
  };
  numeros.forEach((n, i) => {
    const d = dentes[n];
    sitiosNaTela(n, lado).forEach((s, j) => {
      const sp = d?.ausente ? undefined : d?.sitios?.[s];
      if (sp?.ps == null) return fecha();
      const x = i * W + (j + 0.5) * (W / 3);
      const mg = sp.mg ?? 0;
      atualM.push({ x, y: y(mg) });
      atualF.push({ x, y: y(mg + sp.ps) });
    });
  });
  fecha();
  const pts = (l: { x: number; y: number }[]) => l.map((p) => `${p.x},${p.y}`).join(' ');
  const grade = Array.from({ length: 30 }, (_, k) => k - 11).filter((mm) => mm !== 0);

  return (
    <svg className="perio-grafico" viewBox={`0 0 ${numeros.length * W} ${altura}`} preserveAspectRatio="none" aria-hidden="true">
      {numeros.map((n, i) => {
        const d = dentes[n];
        const des = desenhoDente(n, i * W + W / 2, y, !!d?.implante);
        return (
          <g key={n} className={`pg-dente${d?.ausente ? ' pg-dente--ausente' : ''}${des.implante ? ' pg-dente--implante' : ''}`}>
            {des.raizes.map((r, k) => (
              <path key={k} className="pg-raiz" d={r} />
            ))}
            <path className="pg-coroa" d={des.coroa} />
          </g>
        );
      })}
      {grade.map((mm) => (
        <line key={mm} className={mm % 5 ? 'pg-grade' : 'pg-grade pg-grade--5'} x1={0} x2={numeros.length * W} y1={y(mm)} y2={y(mm)} />
      ))}
      {numeros.map((n, i) => (i > 0 ? <line key={n} className="pg-divisa" x1={i * W} x2={i * W} y1={0} y2={altura} /> : null))}
      <line className="pg-jce" x1={0} x2={numeros.length * W} y1={jce} y2={jce} />
      {margem.map((m, k) => (
        <g key={k}>
          <polygon className="pg-bolsa" points={`${pts(m)} ${pts([...fundo[k]!].reverse())}`} />
          <polyline className="pg-margem" points={pts(m)} />
          <polyline className="pg-fundo" points={pts(fundo[k]!)} />
        </g>
      ))}
    </svg>
  );
}

function Bloco({ titulo, numeros, lado, dentes, onMudar }: { titulo: string; numeros: number[]; lado: Lado; dentes: Dentes; onMudar: (d: Dentes) => void }) {
  const sup = ehSuperior(numeros[0]!);
  const nomeLado = lado === 'vestibular' ? 'vestibular' : sup ? 'palatina' : 'lingual';
  const rotSitio = (s: Sitio) => (lado === 'lingual' && sup ? s.replace('L', 'P') : s);
  const vest = lado === 'vestibular';

  const porSitio = (rotulo: string, render: (n: number, s: Sitio, sp: SitioPerio | undefined, ausente: boolean) => ReactNode, classe = '') => (
    <tr className={classe}>
      <th scope="row">{rotulo}</th>
      {numeros.flatMap((n) =>
        sitiosNaTela(n, lado).map((s) => (
          <td key={`${n}${s}`} className={dentes[n]?.ausente ? 'perio-aus' : ''}>
            {render(n, s, dentes[n]?.sitios?.[s], !!dentes[n]?.ausente)}
          </td>
        )),
      )}
    </tr>
  );

  const marca = (campo: 'sangramento' | 'supuracao' | 'placa', nome: string) =>
    porSitio(nome, (n, s, sp, aus) =>
      aus ? null : (
        <button
          type="button"
          className={`perio-ponto perio-ponto--${campo}`}
          aria-pressed={!!sp?.[campo]}
          aria-label={`Dente ${n}, ${rotSitio(s)}, ${nome.toLowerCase()}`}
          onClick={() => onMudar(comSitio(dentes, n, s, { [campo]: !sp?.[campo] }))}
        />
      ),
    );

  return (
    <section className="perio-bloco" aria-label={titulo}>
      <h3 className="perio-titulo">{titulo}</h3>
      <div className="perio-rolagem">
        <table className="perio-tabela">
          <colgroup>
            <col className="perio-col-rotulo" />
            {numeros.flatMap((n) => [0, 1, 2].map((k) => <col key={`${n}-${k}`} />))}
          </colgroup>
          <thead>
            <tr>
              <th scope="col">Dente</th>
              {numeros.map((n) => (
                <th key={n} scope="col" colSpan={3} className={`perio-num${dentes[n]?.ausente ? ' perio-aus' : ''}`}>
                  {n}
                  {dentes[n]?.implante && <span className="perio-imp" title="Implante"> imp</span>}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {vest && (
              <tr>
                <th scope="row">Ausente / implante</th>
                {numeros.map((n) => (
                  <td key={n} colSpan={3} className="perio-par">
                    <button type="button" className="perio-tag" aria-pressed={!!dentes[n]?.ausente} aria-label={`Dente ${n} ausente`} title="Ausente" onClick={() => onMudar(comDente(dentes, n, { ausente: !dentes[n]?.ausente, implante: false }))}>
                      A
                    </button>
                    <button type="button" className="perio-tag" aria-pressed={!!dentes[n]?.implante} aria-label={`Dente ${n} implante`} title="Implante" disabled={!!dentes[n]?.ausente} onClick={() => onMudar(comDente(dentes, n, { implante: !dentes[n]?.implante }))}>
                      I
                    </button>
                  </td>
                ))}
              </tr>
            )}
            {vest && (
              <tr>
                <th scope="row">Mobilidade</th>
                {numeros.map((n) => (
                  <td key={n} colSpan={3} className={dentes[n]?.ausente ? 'perio-aus' : ''}>
                    {!dentes[n]?.ausente && (
                      <button type="button" className="perio-grau" aria-label={`Dente ${n}, mobilidade`} onClick={() => onMudar(comDente(dentes, n, { mobilidade: proximoGrau(dentes[n]?.mobilidade) }))}>
                        {dentes[n]?.mobilidade == null ? '·' : ROMANO[dentes[n]!.mobilidade!]}
                      </button>
                    )}
                  </td>
                ))}
              </tr>
            )}
            <tr>
              <th scope="row">Furca</th>
              {numeros.map((n) => (
                <td key={n} colSpan={3} className={`perio-par${dentes[n]?.ausente ? ' perio-aus' : ''}`}>
                  {!dentes[n]?.ausente &&
                    furcasDe(n, lado).map((f) => {
                      const g = dentes[n]?.furca?.[f];
                      return (
                        <button
                          key={f}
                          type="button"
                          className="perio-grau"
                          aria-label={`Dente ${n}, furca ${f}`}
                          title={`Furca ${f}`}
                          onClick={() => {
                            const furca = { ...(dentes[n]?.furca ?? {}) };
                            const p = proximoGrau(g);
                            if (p == null) delete furca[f];
                            else furca[f] = p;
                            onMudar(comDente(dentes, n, { furca }));
                          }}
                        >
                          {g == null ? (furcasDe(n, lado).length > 1 ? f.toLowerCase() : '·') : ROMANO[g]}
                        </button>
                      );
                    })}
                </td>
              ))}
            </tr>
            {marca('sangramento', 'Sangramento')}
            {marca('supuracao', 'Supuração')}
            {marca('placa', 'Placa')}
            {porSitio('Margem gengival', (n, s, sp, aus) => (
              <CampoMm valor={sp?.mg} negativo desativado={aus} rotulo={`Dente ${n}, ${rotSitio(s)}, margem gengival`} onMudar={(v) => onMudar(comSitio(dentes, n, s, { mg: v }))} />
            ))}
            {porSitio('Prof. de sondagem', (n, s, sp, aus) => (
              <CampoMm
                valor={sp?.ps}
                negativo={false}
                desativado={aus}
                classe={sp?.ps == null ? '' : sp.ps >= 6 ? 'perio-ps6' : sp.ps >= 4 ? 'perio-ps4' : ''}
                rotulo={`Dente ${n}, ${rotSitio(s)}, profundidade de sondagem`}
                onMudar={(v) => onMudar(comSitio(dentes, n, s, { ps: v }))}
              />
            ))}
            {porSitio('Nível de inserção', (_n, _s, sp, aus) => (aus ? null : <span className="perio-nic">{nic(sp) ?? ''}</span>), 'perio-linha-nic')}
            <tr>
              <th scope="row" className="perio-rot-grafico">
                Gráfico {nomeLado}
              </th>
              <td colSpan={numeros.length * 3} className="perio-cel-grafico">
                <Grafico dentes={dentes} numeros={numeros} lado={lado} />
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>
  );
}

function Indices({ r, antes }: { r: ResumoPerio; antes: ResumoPerio | null }) {
  const itens: { rotulo: string; valor: string; antes?: string; alerta?: boolean }[] = [
    { rotulo: 'Sangramento à sondagem', valor: `${num(r.sangramento_pct)}%`, antes: antes ? `${num(antes.sangramento_pct)}%` : undefined, alerta: r.sangramento_pct > 10 },
    { rotulo: 'Placa', valor: `${num(r.placa_pct)}%`, antes: antes ? `${num(antes.placa_pct)}%` : undefined, alerta: r.placa_pct > 20 },
    { rotulo: 'PS média', valor: `${num(r.ps_media)} mm`, antes: antes ? `${num(antes.ps_media)} mm` : undefined },
    { rotulo: 'NIC médio', valor: `${num(r.nic_medio)} mm`, antes: antes ? `${num(antes.nic_medio)} mm` : undefined },
    { rotulo: 'Sítios 4–5 mm', valor: String(r.ps_4_5), antes: antes ? String(antes.ps_4_5) : undefined },
    { rotulo: 'Sítios ≥ 6 mm', valor: String(r.ps_6_mais), antes: antes ? String(antes.ps_6_mais) : undefined, alerta: r.ps_6_mais > 0 },
    { rotulo: 'Supuração', valor: `${r.supuracao} ${r.supuracao === 1 ? 'sítio' : 'sítios'}`, alerta: r.supuracao > 0 },
    { rotulo: 'Dentes presentes', valor: String(r.dentes_presentes) },
  ];
  return (
    <dl className="perio-indices">
      {itens.map((i) => (
        <div key={i.rotulo} className={i.alerta ? 'perio-indice perio-indice--alerta' : 'perio-indice'}>
          <dt>{i.rotulo}</dt>
          <dd>
            {i.valor}
            {i.antes !== undefined && <span className="muted pequeno"> (antes {i.antes})</span>}
          </dd>
        </div>
      ))}
    </dl>
  );
}

export function Periodontograma({ pacienteId }: { pacienteId: number }) {
  const [exames, setExames] = useState<Exame[] | null>(null);
  const [selId, setSelId] = useState<number | null>(null);
  const [rascunho, setRascunho] = useState<Pick<Exame, 'id' | 'data' | 'observacao' | 'dentes'> | null>(null);
  const [erro, setErro] = useState('');
  const [salvando, setSalvando] = useState(false);
  const [pendente, setPendente] = useState(false);
  const [confirmarArquivo, setConfirmarArquivo] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const ultimo = useRef(rascunho);

  useEffect(() => {
    api<Exame[]>(`/pacientes/${pacienteId}/periodontogramas`)
      .then((l) => {
        setExames(l);
        if (l[0]) setSelId(l[0].id);
      })
      .catch((e: Error) => setErro(e.message));
  }, [pacienteId]);

  const salvarAgora = useCallback(async (r: NonNullable<typeof rascunho>) => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    setPendente(false);
    setSalvando(true);
    try {
      const salvo = await api<Exame>(`/periodontogramas/${r.id}`, { method: 'PUT', body: { data: r.data, observacao: r.observacao, dentes: r.dentes } });
      setExames((l) => (l ?? []).map((e) => (e.id === salvo.id ? salvo : e)).sort((a, b) => (a.data < b.data ? 1 : a.data > b.data ? -1 : b.id - a.id)));
      setErro('');
    } catch (e) {
      setErro(`Não salvou o exame: ${(e as Error).message}. Suas anotações continuam na tela; altere qualquer campo para tentar de novo.`);
    }
    setSalvando(false);
  }, []);

  // Ao trocar de exame ou sair da aba, salva o que estiver pendente.
  useEffect(
    () => () => {
      if (timer.current && ultimo.current) void salvarAgora(ultimo.current);
    },
    [selId, salvarAgora],
  );

  useEffect(() => {
    const e = exames?.find((x) => x.id === selId);
    if (e && rascunho?.id !== e.id) {
      const r = { id: e.id, data: e.data, observacao: e.observacao, dentes: e.dentes };
      setRascunho(r);
      ultimo.current = r;
    }
    if (!e && rascunho) setRascunho(null);
  }, [exames, selId, rascunho]);

  const mudar = (m: Partial<Pick<Exame, 'data' | 'observacao' | 'dentes'>>) => {
    if (!rascunho) return;
    const r = { ...rascunho, ...m };
    setRascunho(r);
    ultimo.current = r;
    setPendente(true);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => void salvarAgora(r), 800);
  };

  const novo = async () => {
    try {
      if (timer.current && ultimo.current) await salvarAgora(ultimo.current);
      const e = await api<Exame>(`/pacientes/${pacienteId}/periodontogramas`, { method: 'POST', body: { data: hoje() } });
      setExames((l) => [e, ...(l ?? [])]);
      setSelId(e.id);
      setErro('');
    } catch (e) {
      setErro((e as Error).message);
    }
  };

  const arquivar = async () => {
    if (!rascunho) return;
    try {
      if (timer.current) clearTimeout(timer.current);
      timer.current = null;
      await api(`/periodontogramas/${rascunho.id}/arquivar`, { method: 'POST' });
      const resto = (exames ?? []).filter((e) => e.id !== rascunho.id);
      setExames(resto);
      setSelId(resto[0]?.id ?? null);
      setConfirmarArquivo(false);
    } catch (e) {
      setErro((e as Error).message);
    }
  };

  if (!exames) return erro ? <p className="erro">{erro}</p> : <p className="muted">Carregando…</p>;

  const idx = exames.findIndex((e) => e.id === selId);
  const anterior = idx >= 0 ? exames[idx + 1] ?? null : null;
  const r = rascunho ? resumo(rascunho.dentes) : null;

  return (
    <div className="perio">
      <div className="odonto-topo">
        <div className="chips" role="group" aria-label="Exames periodontais">
          {exames.map((e) => (
            <button key={e.id} type="button" className="chip" aria-pressed={e.id === selId} onClick={() => setSelId(e.id)}>
              {dataBR(e.data)}
            </button>
          ))}
          <button type="button" className="botao secundario perio-novo" onClick={() => void novo()}>
            + Novo exame
          </button>
        </div>
        {rascunho && (
          <span className="muted pequeno" aria-live="polite">
            {salvando ? 'Salvando…' : pendente ? 'Alterações por salvar' : 'Salvo automaticamente'}
          </span>
        )}
      </div>

      {erro && (
        <p className="erro" role="alert">
          {erro}
        </p>
      )}

      {!rascunho || !r ? (
        <div className="vazio">
          <p>Nenhum exame periodontal ainda.</p>
          <p className="muted pequeno">O novo exame já vem com os dentes ausentes e implantes marcados no odontograma.</p>
        </div>
      ) : (
        <>
          <div className="perio-cabecalho">
            <label className="campo">
              <span>Data do exame</span>
              <input type="date" value={rascunho.data} max={hoje()} onChange={(e) => e.target.value && mudar({ data: e.target.value })} />
            </label>
            <p className="muted pequeno">
              Por {exames[idx]?.autor}
              {anterior ? `. Comparando com o exame de ${dataBR(anterior.data)}.` : '.'}
            </p>
          </div>

          <Indices r={r} antes={anterior?.resumo ?? null} />

          <Bloco titulo="Arcada superior, vestibular" numeros={SUPERIOR} lado="vestibular" dentes={rascunho.dentes} onMudar={(d) => mudar({ dentes: d })} />
          <Bloco titulo="Arcada superior, palatina" numeros={SUPERIOR} lado="lingual" dentes={rascunho.dentes} onMudar={(d) => mudar({ dentes: d })} />
          <Bloco titulo="Arcada inferior, lingual" numeros={INFERIOR} lado="lingual" dentes={rascunho.dentes} onMudar={(d) => mudar({ dentes: d })} />
          <Bloco titulo="Arcada inferior, vestibular" numeros={INFERIOR} lado="vestibular" dentes={rascunho.dentes} onMudar={(d) => mudar({ dentes: d })} />

          <div className="perio-legenda muted pequeno">
            <p>
              <strong>Como preencher:</strong> digite os milímetros e o cursor passa sozinho para o próximo sítio (para 1 mm ou valores de 10 em diante, digite e aperte Enter). Margem
              gengival a partir da junção cemento-esmalte: positiva é recessão, negativa é margem acima da junção. Nível de inserção = sondagem + margem.
            </p>
            <p className="perio-chaves">
              <span><i className="pg-k pg-k--margem" /> margem gengival</span>
              <span><i className="pg-k pg-k--fundo" /> fundo da bolsa</span>
              <span><i className="pg-k pg-k--jce" /> junção cemento-esmalte</span>
              <span><i className="perio-ponto perio-ponto--sangramento on" /> sangramento</span>
              <span><i className="perio-ponto perio-ponto--supuracao on" /> supuração</span>
              <span><i className="perio-ponto perio-ponto--placa on" /> placa</span>
            </p>
          </div>

          <label className="campo">
            <span>Observações do exame</span>
            <textarea rows={3} maxLength={2000} value={rascunho.observacao ?? ''} onChange={(e) => mudar({ observacao: e.target.value })} placeholder="Ex.: diagnóstico, plano de tratamento periodontal, data da reavaliação" />
          </label>

          <div className="ficha-acoes">
            {confirmarArquivo ? (
              <>
                <span>O exame sai da lista, mas continua guardado no prontuário.</span>
                <button type="button" className="botao secundario" onClick={() => void arquivar()}>
                  Confirmar arquivamento
                </button>
                <button type="button" className="link" onClick={() => setConfirmarArquivo(false)}>
                  Cancelar
                </button>
              </>
            ) : (
              <button type="button" className="link" onClick={() => setConfirmarArquivo(true)}>
                Arquivar este exame
              </button>
            )}
          </div>
        </>
      )}
    </div>
  );
}
