import type { Metadata } from 'next'
import Link from 'next/link'
import { Container } from '@/components/layout/container'
import { Breadcrumbs } from '@/components/layout/breadcrumbs'
import {
  BROKER_CRECI,
  BROKER_EMAIL,
  BROKER_NAME,
  BROKER_PHONE_DISPLAY,
} from '@/lib/constants'
import { buildMetadata } from '@/lib/metadata'

export const metadata: Metadata = buildMetadata({
  path: '/privacidade',
  title: { absolute: `Política de Privacidade — ${BROKER_NAME}` },
  description: `Como ${BROKER_NAME} coleta, usa e guarda os dados de quem entra em contato pelo site, pelo WhatsApp ou pelo telefone, conforme a LGPD.`,
  alternates: { canonical: '/privacidade' },
})

/// Página institucional exigida antes de o formulário de contato entrar no ar.
///
/// Coletar nome, telefone e mensagem é tratamento de dado pessoal: a LGPD pede
/// que a finalidade, a base legal e o canal de exercício de direitos estejam
/// declarados antes da coleta, não depois. O texto descreve exatamente o que o
/// site faz hoje — nada de cláusula genérica sobre prática que não existe aqui.
export default function PrivacidadePage() {
  return (
    <section className="py-8 lg:py-12">
      <Container>
        <Breadcrumbs items={[{ label: 'Política de Privacidade' }]} />

        <div className="mx-auto max-w-3xl">
          <h1 className="text-2xl font-bold text-cinza-900 sm:text-3xl">
            Política de Privacidade
          </h1>
          <p className="mt-2 text-sm text-cinza-600">
            Atualizada em 19 de dezembro de 2026
          </p>

          <div className="mt-8 space-y-8 leading-relaxed text-cinza-600">
            <div>
              <h2 className="mb-3 text-xl font-bold text-cinza-900">
                Quem trata os seus dados
              </h2>
              <p>
                {BROKER_NAME}, corretor de imóveis inscrito no {BROKER_CRECI},
                atuando em Corumbá-MS e Ladário-MS. É ele quem decide como os
                dados enviados por este site são usados — o que a LGPD chama de{' '}
                <strong className="text-cinza-900">controlador</strong>.
              </p>
              <p className="mt-3">
                Contato para qualquer assunto desta página:{' '}
                <a
                  className="font-medium text-azul-escuro underline underline-offset-4"
                  href={`mailto:${BROKER_EMAIL}`}
                >
                  {BROKER_EMAIL}
                </a>{' '}
                ou {BROKER_PHONE_DISPLAY}.
              </p>
            </div>

            <div>
              <h2 className="mb-3 text-xl font-bold text-cinza-900">
                Quais dados são coletados
              </h2>
              <ul className="space-y-2 pl-5">
                <li className="list-disc">
                  No formulário, recebemos seu primeiro nome, o telefone ou
                  e-mail escolhido para retorno, sua preferência de horário,
                  o motivo do pedido e a mensagem que você decidir enviar.
                  Você também pode indicar a referência, cidade, tipo de imóvel,
                  faixa de preço e prazo de interesse. Não envie documentos ou dados bancários.
                </li>
                <li className="list-disc">
                  O pedido inclui um protocolo, a data e a hora, o imóvel de
                  interesse quando aplicável e o canal de origem indicado no
                  link do anúncio, quando reconhecido. Se você pedir ajuda numa
                  busca, pode revisar os filtros sugeridos na mensagem antes de enviar.
                </li>
                <li className="list-disc">
                  O atendimento pelo Facebook e pelo Marketplace acontece na Meta.
                  Ao abrir o formulário por esses canais, você escolhe o que enviar.
                  O site não importa seu histórico de conversas.
                </li>
                <li className="list-disc">
                  Quando você envia uma mensagem pelo WhatsApp, a conversa e o
                  número ficam nesse canal, sujeito às regras próprias do serviço.
                  O site não lê as mensagens.
                </li>
              </ul>
              <p className="mt-3">
                Para evitar envios abusivos, usamos o endereço IP para gerar
                um identificador temporário, mantido em memória por até 15 minutos.
                Ele não faz parte do seu cadastro. O site não usa cookies de
                rastreamento nem pixels de redes sociais.
              </p>
            </div>

            <div>
              <h2 className="mb-3 text-xl font-bold text-cinza-900">
                Para que servem
              </h2>
              <p>
                O corretor usa seus dados para responder ao pedido, organizar
                retornos, sugerir opções que você solicitou, combinar visitas
                e acompanhar uma eventual negociação. O histórico de atendimento
                registra etapas e horários. Enviar um pedido não inscreve você
                em uma lista de publicidade.
              </p>
              <p className="mt-3">
                A equipe de atendimento faz a triagem inicial e pode encaminhar o pedido
                ao corretor com o histórico necessário. As preferências ajudam a organizar
                o atendimento e sugerir imóveis disponíveis. Você pode pedir atendimento
                sem preencher essas preferências. Não fazemos análise de crédito pelo formulário.
              </p>
              <p className="mt-3">
                Seus dados{' '}
                <strong className="text-cinza-900">
                  não são vendidos, alugados nem repassados para lista de
                  terceiros
                </strong>
                . São compartilhados apenas quando a própria negociação exige —
                com o proprietário do imóvel, com o banco em caso de
                financiamento, ou com o cartório na lavratura — e sempre no
                mínimo necessário.
              </p>
            </div>

            <div>
              <h2 className="mb-3 text-xl font-bold text-cinza-900">
                Com que base legal
              </h2>
              <p>
                O tratamento se apoia no artigo 7º da Lei 13.709/2018 (LGPD).
              </p>
              <ul className="mt-3 space-y-2 pl-5">
                <li className="list-disc">
                  <strong className="text-cinza-900">Inciso V</strong> — execução
                  de contrato ou de procedimentos preliminares a pedido do
                  titular. É o caso de quem procura o corretor para comprar,
                  vender ou alugar.
                </li>
                <li className="list-disc">
                  <strong className="text-cinza-900">Inciso I</strong> —
                  consentimento, quando você envia uma mensagem apenas para
                  receber informação, sem negociação em curso.
                </li>
              </ul>
            </div>

            <div>
              <h2 className="mb-3 text-xl font-bold text-cinza-900">
                Por quanto tempo ficam guardados
              </h2>
              <ul className="mt-3 space-y-2 pl-5">
                <li className="list-disc">
                  Contato que não virou negociação:{' '}
                  <strong className="text-cinza-900">até 12 meses</strong>, e
                  então é apagado.
                </li>
                <li className="list-disc">
                  Negociação concluída:{' '}
                  <strong className="text-cinza-900">5 anos</strong>, prazo em
                  que a documentação da transação pode ser exigida.
                </li>
                <li className="list-disc">
                  A qualquer momento você pode pedir a exclusão antes desses
                  prazos, salvo o que a lei obrigue a manter.
                </li>
              </ul>
            </div>

            <div>
              <h2 className="mb-3 text-xl font-bold text-cinza-900">
                Seus direitos
              </h2>
              <p>
                O artigo 18 da LGPD garante que você peça, a qualquer momento e
                sem custo: confirmação de que existe tratamento, acesso aos
                dados, correção do que estiver errado, anonimização ou exclusão,
                portabilidade, informação sobre com quem foram compartilhados, e
                revogação do consentimento.
              </p>
              <p className="mt-3">
                Basta escrever para{' '}
                <a
                  className="font-medium text-azul-escuro underline underline-offset-4"
                  href={`mailto:${BROKER_EMAIL}`}
                >
                  {BROKER_EMAIL}
                </a>
                . O prazo de resposta é de até 15 dias.
              </p>
            </div>

            <div>
              <h2 className="mb-3 text-xl font-bold text-cinza-900">
                Segurança e serviços de terceiros
              </h2>
              <p>
                O site usa HTTPS. A equipe de triagem recebe os dados de contato
                e as mensagens dos formulários. O corretor pode consultar os
                pedidos que a equipe encaminhar para ele. Quem acompanha
                a operação vê totais, sem identificar os interessados. O painel
                privado usa um cookie de sessão para autenticar o acesso.
              </p>
              <p className="mt-3">
                A hospedagem mantém o site e o banco de dados. Quando ativados,
                avisos internos por e-mail informam o corretor sobre novos pedidos
                sem incluir os dados do interessado. Se você escolher o retorno
                por e-mail, o provedor processa o endereço e o conteúdo necessários
                para entregar a resposta.
              </p>
            </div>

            <div>
              <h2 className="mb-3 text-xl font-bold text-cinza-900">
                Mudanças nesta política
              </h2>
              <p>
                Se algo aqui mudar, a data no topo da página é atualizada.
                Alteração que afete de forma relevante o uso dos seus dados será
                avisada pelo canal em que você entrou em contato.
              </p>
            </div>

            <div className="rounded-xl border border-cinza-200 bg-cinza-50 p-6">
              <p className="text-sm">
                Dúvida sobre esta política ou sobre os seus dados?{' '}
                <Link
                  href="/contato"
                  className="font-semibold text-azul-escuro underline underline-offset-4"
                >
                  Fale comigo
                </Link>
                .
              </p>
            </div>
          </div>
        </div>
      </Container>
    </section>
  )
}
