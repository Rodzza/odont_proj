import { useEffect, type ReactNode } from 'react';
import { Rodape } from '../components/Rodape';
import { abrirPreferenciasCookies } from '../lib/consentimento';
import { EMPRESA as E, VERSAO_LEGAL } from '../lib/empresa';
import { PAGINAS, type PaginaLegal } from '../lib/legal';
import './legal.css';

/**
 * Política de Privacidade, Termos de Uso, Política de Cookies e Perguntas frequentes (preço, cancelamento
 * e reembolso). Abrem sem login em /#privacidade, /#termos, /#cookies e /#faq.
 *
 * Textos revisados na auditoria LGPD de 14/12/2026. NÃO substituem revisão de advogado: ver o relatório.
 * Ao mudar um texto, suba VERSAO_LEGAL (lib/empresa.ts) e VERSAO_* (backend/app/lgpd.py).
 */
const Secao = ({ titulo, children }: { titulo: string; children: ReactNode }) => (
  <section className="legal-secao">
    <h2>{titulo}</h2>
    {children}
  </section>
);

function Tabela({ cab, linhas }: { cab: string[]; linhas: ReactNode[][] }) {
  return (
    <div className="legal-tabela-rolagem">
      <table className="legal-tabela">
        <thead>
          <tr>{cab.map((c) => <th key={c} scope="col">{c}</th>)}</tr>
        </thead>
        <tbody>
          {linhas.map((l, i) => (
            <tr key={i}>{l.map((c, j) => <td key={j}>{c}</td>)}</tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

const Quem = () => (
  <p>
    O DentFlow é oferecido por <strong>{E.razaoSocial}</strong>, {E.documento}, com endereço em {E.endereco}. Contato: {E.email}.
  </p>
);

function Privacidade() {
  return (
    <>
      <Secao titulo="1. Quem cuida dos dados e em qual papel">
        <Quem />
        <p>A Lei Geral de Proteção de Dados (LGPD, Lei 13.709/2018) separa dois papéis, e no DentFlow eles são diferentes conforme o dado:</p>
        <ul>
          <li>
            <strong>Dados da conta</strong> (quem contrata e usa o sistema: clínica, dentistas e secretárias): o DentFlow é o{' '}
            <strong>controlador</strong>. Decidimos o que coletar e para quê, como descrito abaixo.
          </li>
          <li>
            <strong>Dados dos pacientes</strong> (cadastro, anamnese, odontograma, periodontograma, evolução, anexos como raio-X,
            orçamentos e pagamentos): a <strong>clínica é a controladora</strong> e o DentFlow é o <strong>operador</strong>. Só
            tratamos esses dados para prestar o serviço à clínica, seguindo as instruções dela.
          </li>
        </ul>
      </Secao>

      <Secao titulo="2. Dados da conta que coletamos, para quê e com qual base legal">
        <p>Pedimos só o que o sistema usa. Nada é usado para publicidade nem vendido.</p>
        <Tabela
          cab={['Dado', 'Para que usamos', 'Base legal (LGPD)']}
          linhas={[
            ['Nome da clínica, CPF ou CNPJ, razão social e endereço', 'Identificar quem contrata, emitir nota fiscal e evitar contas falsas (o CNPJ é conferido na Receita Federal)', 'Execução de contrato (art. 7º, V) e obrigação legal fiscal (art. 7º, II)'],
            ['Nome do dentista e número do CRO', 'Confirmar que a conta é de um profissional habilitado', 'Execução de contrato (art. 7º, V) e legítimo interesse na prevenção a fraude (art. 7º, IX)'],
            ['E-mail e senha', 'Entrar no sistema. A senha é guardada só de forma cifrada (Argon2); ninguém consegue lê-la', 'Execução de contrato (art. 7º, V)'],
            ['WhatsApp da clínica', 'Suporte e avisos sobre a conta e a cobrança', 'Execução de contrato (art. 7º, V)'],
            ['Logo da clínica (opcional)', 'Mostrar no menu do sistema', 'Execução de contrato (art. 7º, V)'],
            ['Respostas do primeiro acesso (objetivo, equipe, como agenda hoje)', 'Montar a tela inicial do seu jeito e, de forma agregada, saber em que passo os clientes têm dificuldade', 'Legítimo interesse (art. 7º, IX)'],
            ['Registros de acesso (IP, data, hora e ação feita)', 'Segurança, auditoria de quem viu ou mudou cada dado e cumprimento do Marco Civil da Internet', 'Obrigação legal (art. 7º, II; Lei 12.965/2014, art. 15)'],
            ['Plano, situação da assinatura e identificadores da Stripe', 'Cobrar, liberar os recursos do plano e mostrar a renovação', 'Execução de contrato (art. 7º, V)'],
            ['Aceites dos termos (versão, data, IP) e pedidos de reembolso', 'Provar o que foi aceito e responder pedidos no prazo', 'Exercício regular de direitos (art. 7º, VI)'],
          ]}
        />
        <p>
          <strong>Cartão de crédito:</strong> é digitado na página de pagamento da Stripe. O DentFlow não vê nem guarda o número do
          cartão.
        </p>
      </Secao>

      <Secao titulo="3. Dados de pacientes (dados de saúde)">
        <p>
          Dados de saúde são <strong>dados pessoais sensíveis</strong> (LGPD, art. 5º, II e art. 11). A clínica, como controladora,
          define a base legal, em geral a tutela da saúde por profissional de saúde (art. 11, II, f) e a obrigação de manter o
          prontuário (Lei 13.787/2018 e normas do Conselho Federal de Odontologia). Como operador, o DentFlow se compromete a:
        </p>
        <ul>
          <li>usar esses dados <strong>só para prestar o serviço</strong> à clínica;</li>
          <li><strong>nunca</strong> usá-los para marketing, publicidade, analytics, perfilamento, venda ou treinamento de inteligência artificial de terceiros;</li>
          <li>separar os dados de cada clínica: uma clínica nunca acessa dados de outra (isso é testado automaticamente a cada mudança no sistema);</li>
          <li>limitar o acesso por perfil: o perfil <strong>secretária</strong> vê agenda, cadastro e financeiro, mas não o prontuário clínico (anamnese, evolução, odontograma, periodontograma e anexos). O bloqueio é feito no servidor;</li>
          <li>registrar quem criou, viu ou mudou cada dado do prontuário, com data e IP;</li>
          <li>guardar anexos (raio-X, fotos, PDFs) em armazenamento privado, que só abre pelo sistema, com login.</li>
        </ul>
        <p>
          <strong>Se você é paciente</strong> e quer acessar, corrigir ou saber como seus dados são usados, fale com a clínica onde é
          atendido: ela é a responsável. Se o pedido chegar a nós, encaminhamos à clínica.
        </p>
      </Secao>

      <Secao titulo="4. Com quem compartilhamos">
        <p>Só com empresas que fazem o sistema funcionar (suboperadores), com o mínimo necessário:</p>
        <Tabela
          cab={['Empresa', 'O que faz', 'Onde', 'Que dados recebe']}
          linhas={[
            ['Supabase', 'Banco de dados e armazenamento de arquivos', 'São Paulo, Brasil', 'Todos os dados do sistema, cifrados em trânsito'],
            ['Render', 'Servidor que roda o sistema', 'Estados Unidos', 'Os dados passam por ele ao usar o sistema'],
            ['Vercel', 'Hospeda as telas do sistema', 'Estados Unidos e rede global', 'Endereço IP e dados técnicos de quem abre o site'],
            ['Stripe', 'Pagamento da assinatura', 'Estados Unidos e Brasil', 'Nome, e-mail, plano e dados do cartão (digitados na Stripe)'],
            ['BrasilAPI e CNPJá', 'Consulta pública do CNPJ e do CEP no cadastro', 'Brasil', 'Só o número do CNPJ ou do CEP'],
          ]}
        />
        <p>
          Quando o dado sai do Brasil (Render, Vercel e Stripe), a transferência segue o art. 33 da LGPD, com as garantias
          contratuais desses fornecedores. Também podemos compartilhar dados quando uma lei ou ordem judicial exigir.
        </p>
      </Secao>

      <Secao titulo="5. Por quanto tempo guardamos">
        <ul>
          <li><strong>Conta ativa:</strong> enquanto a assinatura existir.</li>
          <li>
            <strong>Depois do fim da assinatura:</strong> os dados ficam disponíveis para consulta e exportação por {E.diasGuardaAposCancelar}.
            Depois disso, são apagados ou anonimizados, exceto o que a lei manda guardar.
          </li>
          <li><strong>Registros de acesso:</strong> no mínimo 6 meses (Marco Civil da Internet, art. 15).</li>
          <li><strong>Dados de cobrança e fiscais:</strong> 5 anos (legislação tributária).</li>
          <li><strong>Aceites e pedidos de reembolso:</strong> 5 anos, para defesa em eventual processo.</li>
          <li>
            <strong>Prontuário dos pacientes:</strong> a guarda é responsabilidade da clínica (mínimo de 20 anos, Lei 13.787/2018, art. 6º).
            Antes de encerrar a conta, a clínica deve pedir a exportação completa pelo e-mail {E.email}.
          </li>
        </ul>
      </Secao>

      <Secao titulo="6. Seus direitos e como pedir">
        <p>Pelo art. 18 da LGPD, você pode pedir, sobre os seus dados:</p>
        <ul>
          <li>confirmação de que tratamos seus dados e acesso a eles;</li>
          <li>correção de dados incompletos ou errados;</li>
          <li>anonimização, bloqueio ou eliminação de dados desnecessários ou tratados em desacordo com a lei;</li>
          <li>portabilidade a outro fornecedor;</li>
          <li>informação sobre com quem compartilhamos;</li>
          <li>revogação do consentimento, quando ele for a base legal, e eliminação dos dados tratados com ele;</li>
          <li>oposição a tratamento feito sem consentimento que não cumpra a lei.</li>
        </ul>
        <p>
          <strong>Como pedir:</strong> escreva para o encarregado de dados, {E.encarregado}, em {E.emailPrivacidade}. Respondemos em até 15
          dias. Se não ficar satisfeito, você pode reclamar à Autoridade Nacional de Proteção de Dados (ANPD), em gov.br/anpd.
        </p>
        <p>O DentFlow não toma decisões automatizadas sobre você.</p>
      </Secao>

      <Secao titulo="7. Segurança">
        <p>
          Conexão sempre cifrada (HTTPS), senhas cifradas, sessão que expira em 12 horas e termina ao sair, bloqueio após tentativas
          erradas de senha, separação dos dados por clínica no servidor e no banco de dados, e anexos em armazenamento privado.
          Nenhum sistema é 100% seguro. Se acontecer um incidente que possa causar risco ou dano relevante, avisamos a clínica e a
          ANPD, como manda o art. 48 da LGPD.
        </p>
      </Secao>

      <Secao titulo="8. Cookies">
        <p>
          Não usamos cookies de publicidade nem de estatística. Veja a lista completa na <a href="#cookies">Política de Cookies</a>.
        </p>
      </Secao>

      <Secao titulo="9. Mudanças nesta política">
        <p>
          Quando esta política mudar, avisamos no sistema antes de a mudança valer. Versão em vigor: {VERSAO_LEGAL}.
        </p>
      </Secao>
    </>
  );
}

function Termos() {
  return (
    <>
      <Secao titulo="1. Quem oferece o serviço">
        <Quem />
        <p>Ao criar a conta e marcar o aceite, você concorda com estes Termos e declara ter lido a <a href="#privacidade">Política de Privacidade</a>.</p>
      </Secao>

      <Secao titulo="2. O serviço">
        <p>
          O DentFlow é um sistema online de gestão para consultórios odontológicos: agenda, cadastro de pacientes, prontuário,
          odontograma, periodontograma, orçamentos, tratamentos e financeiro. Os recursos de cada plano estão na tela Plano.
        </p>
      </Secao>

      <Secao titulo="3. Sua conta">
        <ul>
          <li>Os dados do cadastro precisam ser verdadeiros. Conferimos o CNPJ na Receita e o CRO no conselho regional.</li>
          <li>Você é responsável por guardar sua senha e pelo que é feito com ela. Avise-nos se suspeitar de uso indevido.</li>
          <li>O dentista responsável decide quem da equipe tem acesso e com qual perfil (dentista ou secretária).</li>
        </ul>
      </Secao>

      <Secao titulo="4. Responsabilidades da clínica">
        <ul>
          <li>A clínica é a controladora dos dados dos pacientes: define a base legal, informa os pacientes sobre o uso dos dados e atende os pedidos deles.</li>
          <li>O conteúdo clínico (diagnóstico, anotações, tratamentos) é de responsabilidade do profissional que o registra.</li>
          <li>
            O DentFlow ainda não tem certificação de prontuário eletrônico (SBIS/CFO) nem assinatura digital ICP-Brasil. Até ter,
            siga a orientação do seu conselho sobre manter cópia impressa e assinada do prontuário.
          </li>
          <li>Não use o sistema para guardar dados que não tenham relação com o atendimento.</li>
        </ul>
      </Secao>

      <Secao titulo="5. Responsabilidades do DentFlow">
        <ul>
          <li>Tratar os dados dos pacientes só para prestar o serviço, como operador, nos termos da <a href="#privacidade">Política de Privacidade</a>.</li>
          <li>Manter o sistema seguro e funcionando. Podem ocorrer paradas para manutenção ou falhas de fornecedores; buscamos avisar antes das paradas programadas.</li>
          <li>Prestar suporte pelo e-mail {E.email}.</li>
        </ul>
      </Secao>

      <Secao titulo="6. Planos, preço e pagamento">
        <ul>
          <li>O preço de cada plano aparece na tela Plano <strong>antes</strong> do pagamento. É o valor total mensal: não há taxa de adesão nem taxa escondida.</li>
          <li>O pagamento é por <strong>cartão de crédito</strong>, processado pela Stripe. Pix e boleto ainda não são aceitos.</li>
          <li>
            <strong>A assinatura renova automaticamente todo mês</strong>, no mesmo dia da contratação, pelo valor do plano, até você
            cancelar. A data da próxima renovação aparece na tela Plano.
          </li>
          <li>Ao trocar de plano no meio do mês, a diferença é cobrada ou vira crédito de forma proporcional.</li>
          <li>Se o pagamento falhar, você continua usando enquanto a Stripe tenta cobrar de novo. Se não der certo, a conta fica em modo só leitura até regularizar: nada é apagado.</li>
          <li>Mudanças de preço são avisadas no sistema e por e-mail com [PREENCHER: antecedência mínima, ex.: 30 dias] de antecedência. Quem não concordar pode cancelar sem custo.</li>
          <li>Contas do programa Fundador não pagam enquanto o programa durar e serão avisadas com antecedência antes de qualquer cobrança.</li>
        </ul>
      </Secao>

      <Secao titulo="7. Cancelamento">
        <p>
          Você pode cancelar a qualquer momento, sem multa e sem fidelidade, em <strong>Plano → Cancelar assinatura</strong>, com um
          clique de confirmação. O acesso continua até o fim do período já pago e não há nova cobrança. Depois, os dados ficam
          disponíveis para consulta e exportação por {E.diasGuardaAposCancelar}.
        </p>
      </Secao>

      <Secao titulo="8. Reembolso">
        <p>As regras de reembolso, prazos e como pedir estão nas <a href="#faq">Perguntas frequentes</a>.</p>
      </Secao>

      <Secao titulo="9. Uso proibido">
        <p>
          Não é permitido tentar acessar dados de outra clínica, burlar a segurança, revender o acesso, usar robôs para criar contas
          ou usar o sistema para fins ilegais. Nesses casos, a conta pode ser suspensa.
        </p>
      </Secao>

      <Secao titulo="10. Propriedade">
        <p>O sistema DentFlow pertence a {E.razaoSocial}. Os dados que a clínica registra pertencem à clínica e aos seus pacientes.</p>
      </Secao>

      <Secao titulo="11. Encerramento pelo DentFlow">
        <p>
          Se o DentFlow deixar de existir ou encerrar uma conta sem culpa da clínica, avisamos com [PREENCHER: antecedência, ex.: 60
          dias] e entregamos a exportação completa dos dados.
        </p>
      </Secao>

      <Secao titulo="12. Mudanças, lei e foro">
        <p>
          Avisamos mudanças nestes Termos no sistema antes de valerem. Vale a lei brasileira. Quando a clínica for consumidora, vale o
          foro do domicílio dela (Código de Defesa do Consumidor); nos demais casos, o foro de {E.foro}. Versão em vigor: {VERSAO_LEGAL}.
        </p>
      </Secao>
    </>
  );
}

function Cookies() {
  return (
    <>
      <Secao titulo="O que usamos">
        <p>
          O DentFlow <strong>não usa cookies próprios</strong> e <strong>não tem Google Analytics, Pixel da Meta, Google Tag ou
          qualquer outro rastreador</strong>. As fontes de letra são servidas pelo próprio DentFlow. O que guardamos no seu navegador
          são estes itens, em armazenamento local (tecnologia parecida com cookie):
        </p>
        <Tabela
          cab={['Nome', 'Tipo', 'Para quê', 'Por quanto tempo', 'Essencial?']}
          linhas={[
            ['odonto.sessao', 'Armazenamento da aba (sessionStorage)', 'Manter você logado nesta aba', 'Até fechar a aba (a sessão expira em 12 horas)', 'Sim'],
            ['dentflow.consentimento', 'Armazenamento local (localStorage)', 'Lembrar sua escolha sobre cookies', 'Até você mudar a escolha ou a política mudar', 'Sim'],
            ['dentflow.menuRecolhido', 'Armazenamento local, só com aceite', 'Lembrar se o menu fica recolhido', 'Até você limpar o navegador. Sem aceite: até fechar a aba', 'Não (preferência)'],
            ['odonto.visao', 'Armazenamento local, só com aceite', 'Lembrar a visão do odontograma (geométrica ou anatômica)', 'Até você limpar o navegador. Sem aceite: até fechar a aba', 'Não (preferência)'],
          ]}
        />
        <p>
          <strong>Página de pagamento:</strong> ao assinar, você vai para a página da Stripe (stripe.com), que usa cookies próprios
          para processar o pagamento e evitar fraude. Esses cookies são da Stripe e seguem a política de privacidade dela.
        </p>
      </Secao>
      <Secao titulo="Estatística e marketing">
        <p>
          Não usamos nenhum hoje. Se um dia usarmos, eles só serão ativados depois do seu aceite no aviso de cookies, e esta página
          será atualizada antes.
        </p>
      </Secao>
      <Secao titulo="Como mudar sua escolha">
        <p>
          <button type="button" className="link" onClick={abrirPreferenciasCookies}>Abrir preferências de cookies</button>. Você também
          pode apagar os dados do site nas configurações do navegador. Versão em vigor: {VERSAO_LEGAL}.
        </p>
      </Secao>
    </>
  );
}

function Faq() {
  const perguntas: [string, ReactNode][] = [
    ['Quanto vou pagar?', <>O valor que aparece no card do plano é o total por mês, por consultório. Não há taxa de adesão, de instalação ou taxa escondida. O mesmo valor aparece na página de pagamento antes de você confirmar.</>],
    ['Quais formas de pagamento são aceitas?', <><strong>Cartão de crédito:</strong> sim, cobrança mensal automática pela Stripe. <strong>Pix:</strong> ainda não aceitamos. <strong>Boleto:</strong> ainda não aceitamos.</>],
    ['A assinatura renova sozinha?', <>Sim. Ela renova automaticamente todo mês, no mesmo dia da contratação, pelo valor do plano, até você cancelar. A data da próxima renovação aparece na tela Plano.</>],
    ['Como cancelo?', <>Em <strong>Plano → Cancelar assinatura</strong>, com um clique de confirmação. Não tem multa, fidelidade nem pergunta para tentar segurar você. O acesso continua até o fim do período já pago e não há nova cobrança. Mudou de ideia? É só tocar em "Desfazer cancelamento".</>],
    ['O que acontece com meus dados depois que cancelo?', <>Você continua vendo tudo até o fim do período pago. Depois, a conta fica em modo só leitura e os dados ficam disponíveis para exportação por {E.diasGuardaAposCancelar}. Lembre que a guarda do prontuário dos pacientes é responsabilidade da clínica por no mínimo 20 anos.</>],
    ['Tenho direito a reembolso?', <><strong>Arrependimento em até 7 dias:</strong> se você assinou pela primeira vez e desistir em até 7 dias, devolvemos 100% do valor pago (Código de Defesa do Consumidor, art. 49). <strong>Cobrança indevida ou em duplicidade:</strong> devolvemos sempre o valor cobrado a mais. <strong>Depois de 7 dias:</strong> {E.regraReembolsoAposArrependimento}.</>],
    ['Como peço o reembolso?', <>No sistema, em <strong>Plano → Pedir reembolso</strong>: o pedido fica registrado com número e data. Você também pode escrever para {E.email}. Respondemos em até {E.prazoRespostaReembolso}.</>],
    ['Quando o dinheiro volta?', <>O estorno é feito no mesmo cartão usado no pagamento. Depois de aprovado, costuma aparecer em 5 a 10 dias úteis, mas pode levar até duas faturas, conforme o banco emissor do cartão.</>],
    ['Posso trocar de plano?', <>Sim, na tela Plano. Subindo de plano, você paga só a diferença proporcional deste mês. Descendo, a diferença vira crédito no próximo pagamento.</>],
    ['Sou Fundador. Vou ser cobrado?', <>Não sem aviso. Contas do programa Fundador não pagam enquanto o programa durar e serão avisadas com antecedência antes de qualquer cobrança.</>],
  ];
  return (
    <div className="legal-faq">
      {perguntas.map(([p, r]) => (
        <details key={p} className="legal-pergunta" open>
          <summary>{p}</summary>
          <p>{r}</p>
        </details>
      ))}
    </div>
  );
}

export function Legal({ pagina, aoVoltar }: { pagina: PaginaLegal; aoVoltar: () => void }) {
  useEffect(() => {
    window.scrollTo?.(0, 0);
    document.title = `${PAGINAS[pagina]} · DentFlow`;
    return () => {
      document.title = 'DentFlow';
    };
  }, [pagina]);

  return (
    <div className="legal">
      <article className="legal-cartao">
        <button type="button" className="link legal-voltar" onClick={aoVoltar}>← Voltar</button>
        <h1>{PAGINAS[pagina]}</h1>
        <p className="muted pequeno">Versão de {VERSAO_LEGAL}</p>
        {pagina === 'privacidade' && <Privacidade />}
        {pagina === 'termos' && <Termos />}
        {pagina === 'cookies' && <Cookies />}
        {pagina === 'faq' && <Faq />}
      </article>
      <Rodape />
    </div>
  );
}
