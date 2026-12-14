import { useEffect, useRef, useState, type FormEvent, type InputHTMLAttributes } from 'react';
import { api, ApiError, type Sessao } from '../lib/api';
import {
  cnpjValido, cpfValido, digitos, mascaraCep, mascaraDocumento, mascaraTelefone, problemaCro, problemaLogo,
  problemaSenha, problemaWhatsapp, UFS,
} from '../lib/cadastro';
import { Rodape } from '../components/Rodape';
import './criar-conta.css';

const BASE = (import.meta.env.VITE_API_URL as string | undefined)?.replace(/\/$/, '') ?? '/api';

type Tipo = 'fisica' | 'juridica';

interface Form {
  clinica: string;
  tipo_pessoa: Tipo;
  documento: string;
  cep: string;
  logradouro: string;
  numero: string;
  complemento: string;
  bairro: string;
  cidade: string;
  uf: string;
  dentista: string;
  cro_uf: string;
  cro_numero: string;
  email: string;
  whatsapp: string;
  senha: string;
  aceite: boolean;
}

const VAZIO: Form = {
  clinica: '', tipo_pessoa: 'juridica', documento: '', cep: '', logradouro: '', numero: '', complemento: '', bairro: '',
  cidade: '', uf: '', dentista: '', cro_uf: '', cro_numero: '', email: '', whatsapp: '', senha: '', aceite: false,
};

interface Receita {
  razao_social: string;
  nome_fantasia: string;
  situacao: string;
  cep: string;
  logradouro: string;
  numero: string;
  complemento: string;
  bairro: string;
  cidade: string;
  uf: string;
}

/** Situação da conferência do CPF/CNPJ, mostrada embaixo do campo. */
type Conferencia =
  | { estado: 'nada' }
  | { estado: 'consultando' }
  | { estado: 'ok'; texto: string }
  | { estado: 'aviso'; texto: string }
  | { estado: 'erro'; texto: string };

type Erros = Partial<Record<keyof Form | 'logo', string>>;

function validar(f: Form, logo: File | null): Erros {
  const e: Erros = {};
  if (f.clinica.trim().length < 2) e.clinica = 'Informe o nome da clínica.';
  const doc = digitos(f.documento);
  if (f.tipo_pessoa === 'fisica' ? !cpfValido(doc) : !cnpjValido(doc)) e.documento = f.tipo_pessoa === 'fisica' ? 'CPF inválido: confira os números.' : 'CNPJ inválido: confira os números.';
  if (digitos(f.cep).length !== 8) e.cep = 'CEP com 8 números.';
  if (f.logradouro.trim().length < 2) e.logradouro = 'Informe a rua.';
  if (!f.numero.trim()) e.numero = 'Informe o número (ou "s/n").';
  if (f.bairro.trim().length < 2) e.bairro = 'Informe o bairro.';
  if (f.cidade.trim().length < 2) e.cidade = 'Informe a cidade.';
  if (!f.uf) e.uf = 'Escolha o estado.';
  if (f.dentista.trim().length < 3) e.dentista = 'Informe o nome do dentista.';
  const cro = problemaCro(f.cro_uf, digitos(f.cro_numero));
  if (cro) e.cro_numero = cro;
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(f.email.trim())) e.email = 'E-mail inválido.';
  const zap = problemaWhatsapp(f.whatsapp);
  if (zap) e.whatsapp = zap;
  const senha = problemaSenha(f.senha);
  if (senha) e.senha = senha;
  if (!f.aceite) e.aceite = 'Aceite os termos para continuar.';
  const l = problemaLogo(logo);
  if (l) e.logo = l;
  return e;
}

async function enviarLogo(token: string, logo: File): Promise<void> {
  const form = new FormData();
  form.append('arquivo', logo);
  const r = await fetch(`${BASE}/clinica/logo`, { method: 'POST', headers: { Authorization: `Bearer ${token}` }, body: form });
  if (!r.ok) throw new Error('logo');
}

export function CriarConta({ aoCriar, aoVoltar }: { aoCriar: (s: Sessao, avisoLogo: boolean) => void; aoVoltar: () => void }) {
  const [f, setF] = useState<Form>(VAZIO);
  const [logo, setLogo] = useState<File | null>(null);
  const [previa, setPrevia] = useState('');
  const [erros, setErros] = useState<Erros>({});
  const [conf, setConf] = useState<Conferencia>({ estado: 'nada' });
  const [cepBuscando, setCepBuscando] = useState(false);
  const [cepAviso, setCepAviso] = useState('');
  const [erro, setErro] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [tentou, setTentou] = useState(false);
  const topo = useRef<HTMLHeadingElement>(null);
  const ultimoCnpj = useRef('');
  const ultimoCep = useRef('');

  useEffect(() => () => {
    if (previa) URL.revokeObjectURL(previa);
  }, [previa]);

  const muda = <K extends keyof Form>(k: K, v: Form[K]) => {
    setF((a) => {
      const novo = { ...a, [k]: v };
      if (tentou) setErros(validar(novo, logo));
      return novo;
    });
  };

  const escolherLogo = (arquivo: File | null) => {
    if (previa) URL.revokeObjectURL(previa);
    const problema = problemaLogo(arquivo);
    setErros((e) => ({ ...e, logo: problema ?? undefined }));
    setLogo(problema ? null : arquivo);
    setPrevia(arquivo && !problema ? URL.createObjectURL(arquivo) : '');
  };

  /** Preenche o endereço vazio com o que veio da Receita ou do CEP (nunca apaga o que a pessoa digitou). */
  const preencher = (d: Partial<Form>) =>
    setF((a) => {
      const novo = { ...a };
      (Object.keys(d) as (keyof Form)[]).forEach((k) => {
        const v = d[k];
        if (typeof v === 'string' && v && !String(a[k]).trim()) (novo as Record<string, unknown>)[k] = k === 'cep' ? mascaraCep(v) : v;
      });
      return novo;
    });

  const conferirDocumento = async (valor = f.documento) => {
    const doc = digitos(valor);
    if (f.tipo_pessoa === 'fisica') {
      if (doc.length === 11) setConf(cpfValido(doc) ? { estado: 'ok', texto: 'CPF válido.' } : { estado: 'erro', texto: 'CPF inválido: confira os números.' });
      return;
    }
    if (doc.length !== 14) return;
    if (!cnpjValido(doc)) {
      setConf({ estado: 'erro', texto: 'CNPJ inválido: confira os números.' });
      return;
    }
    if (ultimoCnpj.current === doc) return;
    ultimoCnpj.current = doc;
    setConf({ estado: 'consultando' });
    try {
      const r = await api<Receita>(`/cadastro/cnpj/${doc}`);
      setConf({ estado: 'ok', texto: `${r.razao_social} · situação ${r.situacao.toLowerCase()} na Receita Federal` });
      preencher({ cep: r.cep, logradouro: r.logradouro, numero: r.numero, complemento: r.complemento, bairro: r.bairro, cidade: r.cidade, uf: r.uf });
      if (!f.clinica.trim() && r.nome_fantasia) preencher({ clinica: r.nome_fantasia });
    } catch (e) {
      const status = e instanceof ApiError ? e.status : 0;
      setConf(status === 503 || status === 0 || status === 429
        ? { estado: 'aviso', texto: 'Não deu para consultar a Receita agora. Pode seguir: conferimos de novo depois.' }
        : { estado: 'erro', texto: (e as Error).message });
      if (status !== 422) ultimoCnpj.current = '';
    }
  };

  const buscarCep = async (valor: string) => {
    const cep = digitos(valor);
    if (cep.length !== 8 || ultimoCep.current === cep) return;
    ultimoCep.current = cep;
    setCepBuscando(true);
    setCepAviso('');
    try {
      const r = await api<{ logradouro: string; bairro: string; cidade: string; uf: string }>(`/cadastro/cep/${cep}`);
      setF((a) => ({ ...a, logradouro: r.logradouro || a.logradouro, bairro: r.bairro || a.bairro, cidade: r.cidade || a.cidade, uf: r.uf || a.uf }));
    } catch (e) {
      setCepAviso((e as Error).message);
    }
    setCepBuscando(false);
  };

  const enviar = async (ev: FormEvent) => {
    ev.preventDefault();
    setTentou(true);
    setErro('');
    const e = validar(f, logo);
    setErros(e);
    if (Object.keys(e).length) {
      setErro('Confira os campos marcados.');
      document.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
      return;
    }
    setEnviando(true);
    try {
      const sessao = await api<Sessao>('/cadastro', {
        method: 'POST',
        body: {
          ...f, documento: digitos(f.documento), cep: digitos(f.cep), whatsapp: digitos(f.whatsapp), cro_numero: digitos(f.cro_numero),
          email: f.email.trim(), complemento: f.complemento.trim() || null,
        },
      });
      let avisoLogo = false;
      if (logo) avisoLogo = await enviarLogo(sessao.token, logo).then(() => false, () => true);
      aoCriar(sessao, avisoLogo);
    } catch (err) {
      setErro((err as Error).message);
      topo.current?.focus();
    }
    setEnviando(false);
  };

  const campo = (k: keyof Form, rotulo: string, props: InputHTMLAttributes<HTMLInputElement> = {}, ajuda?: string) => (
    <div className="campo">
      <label htmlFor={`cc-${k}`}>{rotulo}</label>
      <input
        id={`cc-${k}`} value={String(f[k])} aria-invalid={erros[k] ? true : undefined} aria-describedby={erros[k] ? `erro-${k}` : undefined}
        onChange={(e) => muda(k, e.target.value as never)} {...props}
      />
      {ajuda && !erros[k] && <small className="cc-ajuda">{ajuda}</small>}
      {erros[k] && <small className="cc-erro" id={`erro-${k}`}>{erros[k]}</small>}
    </div>
  );

  const doc = f.tipo_pessoa === 'fisica' ? 'CPF' : 'CNPJ';

  return (
    <div className="login cc">
      <form className="login-cartao cc-cartao" onSubmit={enviar} noValidate>
        <button type="button" className="link cc-voltar" onClick={aoVoltar}>← Já tenho conta</button>
        <span className="marca-dente grande" aria-hidden="true" />
        <h1 ref={topo} tabIndex={-1}>Criar conta</h1>
        <p className="muted cc-sub">Preencha os dados da clínica. Depois disso, montamos o sistema do seu jeito em poucos minutos.</p>

        <fieldset className="cc-bloco">
          <legend>Sua clínica</legend>
          {campo('clinica', 'Nome da clínica', { autoComplete: 'organization', maxLength: 120 })}
          <div className="campo">
            <span>Logo da clínica <em className="muted">(opcional)</em></span>
            <div className="cc-logo">
              <div className="cc-logo-previa" aria-hidden="true">{previa ? <img src={previa} alt="" /> : <span className="marca-dente" />}</div>
              <div className="cc-logo-acoes">
                <label className="botao secundario cc-logo-botao">
                  {logo ? 'Trocar imagem' : 'Escolher imagem'}
                  <input type="file" accept="image/png,image/jpeg,image/webp" className="cc-arquivo" aria-label="Logo da clínica"
                    onChange={(e) => escolherLogo(e.target.files?.[0] ?? null)} />
                </label>
                {logo && <button type="button" className="link" onClick={() => escolherLogo(null)}>Tirar</button>}
                <small className="cc-ajuda">JPG, PNG ou WEBP até 2 MB.</small>
              </div>
            </div>
            {erros.logo && <small className="cc-erro">{erros.logo}</small>}
          </div>
        </fieldset>

        <fieldset className="cc-bloco">
          <legend>CPF ou CNPJ</legend>
          <div className="cc-tipo" role="radiogroup" aria-label="Tipo de pessoa">
            {(['juridica', 'fisica'] as Tipo[]).map((t) => (
              <button key={t} type="button" role="radio" aria-checked={f.tipo_pessoa === t} className="chip"
                onClick={() => {
                  muda('tipo_pessoa', t);
                  muda('documento', '');
                  setConf({ estado: 'nada' });
                  ultimoCnpj.current = '';
                }}>
                {t === 'juridica' ? 'Pessoa jurídica (CNPJ)' : 'Pessoa física (CPF)'}
              </button>
            ))}
          </div>
          <div className="campo">
            <label htmlFor="cc-documento">{doc}</label>
            <input id="cc-documento" inputMode="numeric" value={f.documento} placeholder={f.tipo_pessoa === 'fisica' ? '000.000.000-00' : '00.000.000/0000-00'}
              aria-invalid={erros.documento || conf.estado === 'erro' ? true : undefined}
              onChange={(e) => {
                const v = mascaraDocumento(e.target.value, f.tipo_pessoa);
                muda('documento', v);
                if (conf.estado !== 'nada' && conf.estado !== 'consultando') setConf({ estado: 'nada' });
                if (digitos(v).length === (f.tipo_pessoa === 'fisica' ? 11 : 14)) void conferirDocumento(v);
              }}
              onBlur={() => void conferirDocumento()} />
            {conf.estado === 'consultando' && <small className="cc-ajuda" role="status">Consultando a Receita Federal…</small>}
            {conf.estado === 'ok' && <small className="cc-ok" role="status">✓ {conf.texto}</small>}
            {conf.estado === 'aviso' && <small className="cc-ajuda" role="status">{conf.texto}</small>}
            {conf.estado === 'erro' && <small className="cc-erro" role="alert">{conf.texto}</small>}
            {erros.documento && conf.estado !== 'erro' && <small className="cc-erro">{erros.documento}</small>}
            {f.tipo_pessoa === 'juridica' && conf.estado === 'nada' && !erros.documento && (
              <small className="cc-ajuda">Conferimos na Receita Federal e preenchemos o endereço para você.</small>
            )}
          </div>
        </fieldset>

        <fieldset className="cc-bloco">
          <legend>Endereço da clínica</legend>
          <div className="cc-linha cc-cep">
            {campo('cep', 'CEP', {
              inputMode: 'numeric', autoComplete: 'postal-code', placeholder: '00000-000',
              onChange: (e) => {
                const v = mascaraCep(e.target.value);
                muda('cep', v);
                void buscarCep(v);
              },
            }, cepBuscando ? 'Buscando endereço…' : cepAviso || undefined)}
          </div>
          {campo('logradouro', 'Rua / avenida', { autoComplete: 'address-line1', maxLength: 160 })}
          <div className="cc-linha cc-2">
            {campo('numero', 'Número', { maxLength: 20 })}
            {campo('complemento', 'Complemento (opcional)', { maxLength: 80, placeholder: 'Sala, andar…' })}
          </div>
          {campo('bairro', 'Bairro', { maxLength: 80 })}
          <div className="cc-linha cc-cidade">
            {campo('cidade', 'Cidade', { autoComplete: 'address-level2', maxLength: 80 })}
            <div className="campo">
              <label htmlFor="cc-uf">UF</label>
              <select id="cc-uf" value={f.uf} onChange={(e) => muda('uf', e.target.value)} aria-invalid={erros.uf ? true : undefined}>
                <option value="">—</option>
                {UFS.map((u) => <option key={u}>{u}</option>)}
              </select>
              {erros.uf && <small className="cc-erro">{erros.uf}</small>}
            </div>
          </div>
        </fieldset>

        <fieldset className="cc-bloco">
          <legend>Dentista responsável</legend>
          {campo('dentista', 'Nome completo', { autoComplete: 'name', maxLength: 120 })}
          <div className="cc-linha cc-cro">
            <div className="campo">
              <label htmlFor="cc-cro_uf">CRO (UF)</label>
              <select id="cc-cro_uf" value={f.cro_uf} onChange={(e) => muda('cro_uf', e.target.value)} aria-label="Estado do CRO">
                <option value="">—</option>
                {UFS.map((u) => <option key={u}>{u}</option>)}
              </select>
            </div>
            {campo('cro_numero', 'Número do CRO', { inputMode: 'numeric', maxLength: 7, placeholder: 'Ex.: 1234',
              onChange: (e) => muda('cro_numero', digitos(e.target.value).slice(0, 7)) })}
          </div>
          <small className="cc-ajuda cc-nota">Conferimos o CRO no conselho regional em até 1 dia útil. Você já pode usar o sistema enquanto isso.</small>
        </fieldset>

        <fieldset className="cc-bloco">
          <legend>Contato e acesso</legend>
          {campo('email', 'E-mail', { type: 'email', autoComplete: 'email', maxLength: 254 }, 'É com ele que você entra no sistema.')}
          {campo('whatsapp', 'WhatsApp da clínica', { inputMode: 'tel', autoComplete: 'tel', placeholder: '(91) 98888-7777',
            onChange: (e) => muda('whatsapp', mascaraTelefone(e.target.value)) })}
          {campo('senha', 'Crie uma senha', { type: 'password', autoComplete: 'new-password', maxLength: 200 }, 'Pelo menos 10 caracteres, com letras e números.')}
          <label className="cc-aceite">
            <input type="checkbox" checked={f.aceite} onChange={(e) => muda('aceite', e.target.checked)} aria-invalid={erros.aceite ? true : undefined} />
            <span>
              Li e aceito os <a href="/#termos" target="_blank" rel="noopener">Termos de Uso</a> e li a{' '}
              <a href="/#privacidade" target="_blank" rel="noopener">Política de Privacidade</a> do DentFlow, que explica como
              os dados da clínica e dos pacientes são tratados.
            </span>
          </label>
          {erros.aceite && <small className="cc-erro">{erros.aceite}</small>}
        </fieldset>

        {erro && <p className="erro" role="alert">{erro}</p>}
        <button type="submit" className="botao" disabled={enviando}>
          {enviando ? 'Criando a conta…' : 'Criar conta e continuar'}
        </button>
      </form>
      <Rodape />
    </div>
  );
}
