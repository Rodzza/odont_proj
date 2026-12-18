# DentFlow

Sistema de gestão para consultório odontológico: pacientes, agenda, prontuário com odontograma, orçamentos,
tratamentos e financeiro. Roda no navegador e vira app Android com o mesmo código.

> Para trocar o nome: `APP_NOME` em `frontend/src/App.tsx`, `<title>` em `frontend/index.html` e `app_name`
> em `backend/app/config.py`.

## O que já funciona

| Área | O que faz |
|---|---|
| Login | E-mail e senha (Argon2), sessão de 12 h, bloqueio após 5 tentativas erradas, mesma resposta para e-mail inexistente |
| Pacientes | Cadastro com validação de CPF e telefone, busca por nome, CPF ou telefone, ficha com histórico de consultas; pacientes são **arquivados, nunca apagados** |
| Agenda | Semana de segunda a sábado e dia como página de agenda (blocos do tamanho da duração); toque num horário vazio para marcar; **impede dois pacientes no mesmo horário**; situação (agendada, confirmada, atendida, faltou, cancelada); confirmação pelo WhatsApp com mensagem pronta |
| Anamnese | No modelo da ficha odontológica padrão: informações complementares (RG, profissão, convênio…), anamnese médica, problemas de saúde (sim/não/não sei), odontológica, oclusão, atividade física, declaração do paciente e exame físico com condições pré e pós-tratamento; gera **alertas** que ficam no topo da ficha (alergia, reação à anestesia, gestante, marcapasso, pressão alta…) |
| Odontograma | Visão geométrica ou anatômica (coroa e raízes), numeração FDI, dentição permanente e decídua, 5 faces por dente (cárie, restaurado, a restaurar) e situação do dente (canal, coroa, implante, prótese, ausente, a extrair); salva a cada toque e desfaz se o servidor recusar |
| Periodontograma | Exames datados por paciente: profundidade de sondagem, margem gengival e nível de inserção em 6 sítios por dente, sangramento, supuração, placa, mobilidade e furca; gráfico da margem e do fundo da bolsa; índices (sangramento, placa, bolsas ≥ 4 e ≥ 6 mm) comparados com o exame anterior; novo exame já traz ausentes e implantes do odontograma; salva sozinho |
| Orçamentos | Gerados a partir do odontograma (cárie/a restaurar e a extrair) com os preços da tabela, ou à mão; desconto; aprovação à vista ou em até 24 parcelas; **aprovado não muda**; "orçamento restante" com o que não foi feito |
| Tratamentos | Itens dos orçamentos aprovados e tratamentos avulsos, com dente e faces; **Finalizar** registra na evolução; ver finalizados |
| Financeiro | Recebido no mês por forma de pagamento, a receber, atrasado; contas a receber com lembrete pelo WhatsApp; pagamento **não se apaga**, estorna com motivo; tabela de preços |
| Evolução | Linha do tempo das anotações clínicas com autor e dentes; **não se edita nem se apaga**: correções viram retificações ligadas à original |
| Anexos | Raio-X, fotos e PDF até 10 MB, tipo conferido pelo conteúdo do arquivo; só abrem com login e cada abertura é auditada |
| Auditoria | Registra quem criou, viu ou alterou cada paciente, consulta, anamnese, dente, anotação e anexo, com data e IP |

## Planos e pagamento (Stripe)

| Plano | Preço/mês | Libera |
|---|---|---|
| Essencial | R$ 129 | 1 dentista + 1 secretária; agenda, prontuário, odontograma, periodontograma, orçamentos, contas a receber |
| Profissional | R$ 219 | até 2 dentistas; + painel financeiro, materiais, lembrete por WhatsApp, "precisa de atenção" |
| Clínica | R$ 349 | 3+ dentistas; + Ortodontia, Implantodontia, IA no prontuário |
| Fundador | — | contas de antes da cobrança e testadores: tudo liberado, sem cobrança |

- Consultório sem assinatura é **Fundador** (por isso nenhuma conta antiga perde acesso).
- Tela **Plano** no menu: assinar abre o Checkout da Stripe; quem já assina troca de plano na hora
  (a Stripe cobra/credita a diferença); "Cartão, notas e cancelamento" abre o portal da Stripe.
- A Stripe avisa o backend em `POST /stripe/webhook` (só aceita chamada assinada). Pagamento atrasado
  continua usando; quando a Stripe desiste de cobrar ou a assinatura é cancelada, o consultório fica
  **suspenso**: vê tudo, mas não grava, até assinar de novo.
- Proteger uma rota por plano: `Depends(exige_recurso("painel_financeiro"))` (`backend/app/planos.py`).
  No app: `temRecurso(plano, 'painel_financeiro')` (`frontend/src/lib/plano.ts`).
- Plano manual (cortesia, voltar para Fundador): `python -m app.cli plano --email x@y.com --plano clinica`.

### Configurar (modo de teste)

1. **Stripe** (botão "Modo de teste" ligado):
   - *Catálogo de produtos* → crie 3 produtos (DentFlow Essencial, Profissional, Clínica), cada um com
     preço **recorrente mensal em BRL** (129, 219, 349). Copie o ID de cada preço (`price_...`).
   - *Desenvolvedores → Chaves de API* → copie a chave secreta (`sk_test_...`).
   - *Desenvolvedores → Webhooks* → adicionar destino: `https://odont-proj.onrender.com/stripe/webhook`,
     eventos `checkout.session.completed`, `customer.subscription.created`, `customer.subscription.updated`,
     `customer.subscription.deleted`. Copie o segredo de assinatura (`whsec_...`).
   - *Configurações → Billing → Portal do cliente* → ative e salve (atualizar cartão, ver faturas, cancelar).
2. **Render** → serviço do backend → *Environment*: `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`,
   `STRIPE_PRICE_ESSENCIAL`, `STRIPE_PRICE_PROFISSIONAL`, `STRIPE_PRICE_CLINICA` → salvar (refaz o deploy).
3. **Vercel**: nada a fazer. O link de volta do pagamento usa os endereços de `FRONTEND_URL`.
4. Teste com uma conta de teste e o cartão `4242 4242 4242 4242`, validade futura, qualquer CVC.

Para cobrar de verdade: repita o passo 1 com o modo de teste desligado e troque as 5 variáveis no Render.

## Criar conta (cadastro self-service)

Tela "Criar conta" (link no login, ou direto em `.../#criar-conta`): nome e logo da clínica, CPF ou CNPJ,
endereço (CEP preenche a rua), dentista responsável com CRO, e-mail, WhatsApp e senha. Depois disso a pessoa
cai no onboarding guiado. Conta nova não tem assinatura, então segue como Fundador (mesma regra de hoje).

- **CNPJ**: dígitos verificadores + consulta à Receita pela BrasilAPI (se cair, CNPJá aberto). Só CNPJ ativo.
  Se as duas estiverem fora do ar, a conta é criada e o CNPJ fica `digitos_ok` para conferir depois.
- **CPF**: só dígitos verificadores (não há API gratuita oficial). Consulta paga pode entrar em
  `app/documentos.py::verificar_cpf` (ex.: Serpro Consulta CPF, ~R$ 0,63 por consulta).
- **CRO**: UF + número. Os CROs não têm API pública oficial: a conta fica com CRO `pendente` até o suporte
  conferir no site do CRO da UF. `python -m app.cli cro` lista os pendentes;
  `python -m app.cli cro --email x --situacao verificado|recusado` marca.
- Rotas públicas com limite por IP: 5 contas/hora e 30 consultas de CNPJ/CEP a cada 15 min.
- Logo: JPG/PNG/WEBP até 2 MB, no mesmo armazenamento privado dos anexos; só sai pela API com login.

## IA (Claude)

Inspirado no workshop Arcane 4 (PetCare), adaptado ao consultório. Usa **Agno** + **Claude**; sem `ANTHROPIC_API_KEY`
no `.env` do backend, tudo isso fica desligado e o resto do sistema funciona normal.

| Função | Onde | O que faz |
|---|---|---|
| Triagem de urgência | Ficha → Assistente IA | Queixa do paciente → verde / amarelo / laranja / vermelho, com prazo, motivo e o que dizer ao paciente; considera os alertas da anamnese (modelo rápido: Haiku) |
| Leitura de anexos | Ficha → Anexos → abrir → **Ler com IA** | Lê raio-X, fotos e PDFs direto (sem OCR separado): tipo, resumo, achados por dente (FDI), texto extraído e o que conferir |
| Resumo do prontuário | Ficha → Assistente IA | Resumo para ler em 30 s: alertas, pendências e histórico, com as fontes |
| Perguntar ao prontuário | Ficha → Assistente IA | Chat que responde só com o prontuário e mostra as fontes (anamnese, evolução, odontograma, consultas, leituras de anexo) |
| Busca entre pacientes | Menu → Assistente → Busca | Pergunta sobre todos os pacientes ("quem teve reação à articaína?"): pgvector acha os trechos parecidos e o Claude responde citando os pacientes |
| Secretária | Menu → Assistente | Conversa, busca paciente, vê horários livres e **prepara a consulta** (mesma regra de horário duplo); só entra na agenda quando a pessoa aperta Confirmar |

### Ligar a IA em produção (Render)

1. Crie as chaves: Claude em <https://console.anthropic.com> → *API Keys* → *Create Key*; Voyage em
   <https://dashboard.voyageai.com> → *API Keys* → *Create new secret key*. Copie cada uma (só aparece uma vez).
2. <https://dashboard.render.com> → serviço do backend (`odont-proj`) → *Environment* → *Add Environment Variable*:
   `ANTHROPIC_API_KEY` = chave do Claude; de novo para `VOYAGE_API_KEY` = chave da Voyage.
3. *Save, rebuild, and deploy* (ou *Save changes* e depois *Manual Deploy* → *Deploy latest commit*). Espere ficar *Live*.
4. No DentFlow: Assistente → Busca entre pacientes → **Colocar os prontuários na busca** (uma vez, para o que já existia).

Sem as chaves, as telas mostram "ainda não está ligada" (nunca quebram). A extensão `vector` do Supabase já está ligada.

Decisões:
- **Tudo fica no banco do DentFlow** (Postgres/Supabase): o Claude só recebe uma cópia na hora da pergunta.
- **Chat de um paciente sem vetores**: o prontuário inteiro cabe no contexto do Claude; cada registro vira uma fonte com id
  (`evolucao:12`) que a IA cita.
- **Busca entre pacientes com pgvector**: anamnese, evoluções e leituras de anexo viram vetores (Voyage AI, `VOYAGE_API_KEY`)
  na tabela `trecho_vetor`, no mesmo Postgres, com índice HNSW. Indexa ao salvar; se a Voyage falhar, o prontuário salva
  mesmo assim. "Atualizar a busca" refaz o índice. No SQLite (dev) o vetor fica em JSON e a distância é calculada em Python.
- **LGPD**: CPF, telefone, e-mail e endereço nunca vão para a IA. No prontuário (triagem, resumo, chat, busca) o paciente
  aparece só pelo primeiro nome e idade; a secretária de agenda vê o nome completo e o procedimento das consultas, como
  uma secretária humana. Toda chamada fica na auditoria (`ia:triagem`, `ia:chat`…; envio à Voyage = `indexar:voyage`);
  triagens, leituras e resumos ficam guardados em `analise_ia`.
- **Quem usa**: só o plano Clínica (e Fundador). O que lê prontuário é só do perfil dentista; a secretária usa só a
  secretária de agenda. Sem IA no plano, o prontuário também não é indexado (nada sai para a Voyage).
- **Limite de custo**: `IA_LIMITE_DIARIO` chamadas por consultório a cada 24 h (padrão 150); depois, 429 até o dia seguinte.
  "Atualizar a busca" no máximo 1 vez por hora.
- **A IA sugere, o dentista decide**: nada altera o prontuário sozinho. A secretária só PREPARA a consulta: ela entra na
  agenda quando a pessoa aperta "Confirmar e marcar". Não cancela nem remarca.
- Evolução retificada e anexo arquivado saem da busca entre pacientes. Sem pgvector no banco, o sistema sobe normal e só a
  busca fica desligada.

## Roadmap

1. ~~Base: login, pacientes e agenda~~
2. ~~Prontuário: anamnese, evolução, odontograma interativo, anexos (raio-X) em armazenamento privado~~
3. ~~Financeiro: orçamento a partir do odontograma, tratamentos, parcelas e contas a receber~~
4. App Android (Capacitor) e publicação (Render + Supabase + Vercel)
5. SaaS: cadastro de novos consultórios (o banco já separa tudo por `clinica_id`)

## Stack

- **Backend**: Python 3.12, FastAPI, SQLAlchemy 2, Postgres (SQLite em desenvolvimento), Argon2, JWT
- **Frontend**: React 19 + TypeScript + Vite, CSS próprio (sem framework), fonte Instrument Sans
- **Qualidade**: pytest e Vitest + React Testing Library; GitHub Actions em todo PR; **SonarQube** antes do merge

## Segurança e LGPD

Prontuário é dado de saúde (dado sensível na LGPD). Desde a primeira versão:

- toda tabela de negócio tem `clinica_id`, e um consultório nunca enxerga dado de outro (testado)
- senhas com Argon2; segredos só em variáveis de ambiente; servidor recusa subir sem `SECRET_KEY`
- respostas com `Cache-Control: no-store`, `X-Frame-Options: DENY`, `HSTS`, `Content-Security-Policy`, `Permissions-Policy` e CORS restrito ao site
- limite de tamanho de requisição (corta corpo gigante antes de qualquer parsing ou login)
- freio de força bruta no login em três frentes (e-mail+IP, e-mail e IP) contra ataque direcionado, giro de IP e password spraying
- sessão revogável no servidor: sair ou trocar a senha invalida os tokens já emitidos (um token roubado para de valer)
- trilha de auditoria de acessos e alterações
- paciente não pode ser apagado pela API: a Lei 13.787/2018 exige guarda do prontuário por no mínimo 20 anos

**Privacidade, cookies e cobrança justa (auditoria de 14/12/2026):**
- Política de Privacidade, Termos de Uso, Política de Cookies e Perguntas frequentes abrem sem login em
  `/#privacidade`, `/#termos`, `/#cookies` e `/#faq` (`frontend/src/screens/Legal.tsx`). Dados da empresa e
  regras que só o dono sabe ficam em `frontend/src/lib/empresa.ts` como `[PREENCHER: …]`.
- Aviso de cookies com Recusar/Aceitar/Personalizar (`components/BannerCookies.tsx`). Não há Analytics,
  Pixel nem script de terceiros. Script opcional futuro **só** via `registrarOpcional()` em
  `lib/consentimento.ts` (carrega depois do aceite), nunca direto no `index.html`.
- Perfis: `dentista` (padrão) e `secretaria` (`python -m app.cli papel --email x --papel secretaria`).
  Secretária não acessa prontuário clínico, não finaliza tratamento e não mexe na assinatura: bloqueio no
  servidor (`lgpd.exige_dentista`). Rota clínica nova entra no `prontuario.router` ou usa `exige_dentista`.
- Aceite dos Termos/Política (cadastro) e das condições da assinatura fica em `aceite_termos` (versão, data,
  IP). Mudou o texto? Suba `VERSAO_*` em `backend/app/lgpd.py` e `VERSAO_LEGAL` em `lib/empresa.ts`.
- Plano: valor total, renovação automática, cartão x Pix, **Cancelar assinatura** em um clique
  (`POST /plano/cancelar`, fim do período pago) e **Pedir reembolso** (`POST /plano/reembolso`;
  `python -m app.cli reembolsos` lista; o estorno é feito à mão no painel da Stripe). Checkout só com cartão.
- Supabase: RLS ligado em todas as tabelas, sem políticas (a API pública não lê nada); o backend é dono das
  tabelas e não passa pelo RLS. A cada subida, `lgpd.proteger_tabelas` liga o RLS em tabela nova.

**Anexos (raio-X, fotos) — dado sensível:** em produção, guarde num bucket **privado** do Supabase
Storage (`ARMAZENAMENTO=supabase` + `SUPABASE_URL`/`SUPABASE_BUCKET`/`SUPABASE_SERVICE_KEY`), na mesma
região do banco (SP). O arquivo nunca tem link público: só o backend grava e lê, com a `service_role`
key (que fica só no servidor), e cada abertura passa pela API com login e auditoria. O disco do Render
é efêmero e não deve guardar prontuário. Em desenvolvimento, `ARMAZENAMENTO=disco` (padrão).

**Deploy (Render):** suba a API atrás do proxy com `uvicorn app.main:app --proxy-headers --forwarded-allow-ips="*" --no-access-log`:
- `--proxy-headers`/`--forwarded-allow-ips` para o IP do cliente chegar correto (usado no freio de login);
- `--no-access-log` para o nome/CPF digitado na busca de pacientes (`GET /pacientes?busca=…`) **não** cair no log de acesso do servidor — dado sensível de saúde não deve ficar em log (LGPD). A trilha de auditoria fica no banco, com controle de acesso.

**Auditoria AppSec (17/12/2026):**
- **Verificação em duas etapas (2FA)**, opcional por usuário: menu **Segurança** → ligar → ler o QR Code no
  Google Authenticator/Authy → digitar o código. Gera 8 códigos de recuperação (uso único, guardados só como
  hash). Com ela ligada, a senha certa só devolve um desafio de 5 min; a sessão sai em `POST /auth/2fa/entrar`.
  Código não vale duas vezes; 5 erros = espera de 15 min. Perdeu o celular e os códigos:
  `python -m app.cli desligar-2fa --email x` (só depois de conferir a identidade).
- **Teto geral por IP**: `LIMITE_POR_MINUTO` (padrão 240; 0 desliga), em toda a API menos `/health`.
- **Trava do Cloudflare**: com `SEGREDO_ORIGEM` definido, a API só aceita requisição com o cabeçalho
  `X-DentFlow-Origem` igual ao segredo (posto por uma regra do Cloudflare). Chamada direta ao `.onrender.com`
  leva 403 (menos `/health` e `/stripe/webhook`). Nesse modo o IP do cliente vem do `CF-Connecting-IP`.
  **Só defina a variável depois que o site já estiver chamando a API pelo domínio do Cloudflare.**
- **CSP completa** no site: montada no build em `vite.config.ts` com o endereço de `VITE_API_URL` (vai numa
  `<meta>` do `index.html`, vale na Vercel e no Cloudflare Pages). Cabeçalhos fixos em `vercel.json` e
  `public/_headers` (Cloudflare Pages).
- **Não há painel administrativo web**: tarefas de suporte (CRO, plano, reembolso, 2FA) são pela linha de
  comando `python -m app.cli` no Shell do Render, que já exige acesso à conta do Render. Rota nova de admin,
  se um dia existir, precisa de login + checagem de papel no servidor (como `lgpd.exige_dentista`).
- **Dependências**: `.github/dependabot.yml` (pip, npm e GitHub Actions, toda segunda) e job
  "Dependências vulneráveis" no CI (`pip-audit` + `npm audit --omit=dev`). Na mão:
  `cd backend && pip install pip-audit && pip-audit -r requirements.txt` e
  `cd frontend && npm audit --omit=dev && npm audit fix`.

O freio de login fica em memória — serve para **uma** instância; com mais de uma, mover para um store compartilhado (tabela no Postgres ou Redis). Se adicionar o Sentry, configure o scrubbing de PII (nomes, CPF, e-mail) antes de enviar eventos.

## Rodando localmente

```bash
# backend
cd backend
pip install -r requirements-dev.txt
cp .env.example .env   # preencha SECRET_KEY
python -m app.cli criar-dentista --clinica "Consultório Sorriso" --nome "Dra. Ana" --email ana@exemplo.com
uvicorn app.main:app --reload --port 8000
python -m pytest        # testes

# frontend (outro terminal)
cd frontend
npm install
npm run dev             # http://localhost:5173 (as chamadas /api vão para o backend)
npm test
```

## Estrutura

```
backend/app/
  models.py      tabelas (Clinica, Usuario, Paciente, Consulta, Anamnese, Evolucao, Dente, Anexo, Auditoria)
  routers/       auth, pacientes, consultas, prontuario, financeiro, assinatura (planos e Stripe)
  planos.py      o que cada plano libera e a tabela assinatura
  armazenamento.py  anexos em pasta privada (troca por bucket privado no deploy)
  security.py    senhas, tokens, limite de tentativas
  cli.py         cria o consultório e o dentista
frontend/src/
  screens/       Login, Agenda, ConsultaForm, Pacientes, Anamnese, Odontograma, Orcamentos, Tratamentos, Evolucao, Anexos, Financeiro
  lib/           cliente da API e formatação (com testes)
ci/              SonarQube
```
