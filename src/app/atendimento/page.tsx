import type { Metadata } from 'next'
import Image from 'next/image'
import Link from 'next/link'
import { Container } from '@/components/layout/container'
import { LeadRequest } from '@/components/leads/lead-request'
import { BROKER_SIGNATURE } from '@/lib/constants'
import { searchPreferences } from '@/lib/filtros-selecao'
import { getLeadSource } from '@/lib/lead-source'
import { formatPrice } from '@/lib/format'
import { getPublicSelection } from '@/server/divulgacao/selecao'
import { buildMetadata, NOINDEX_FOLLOW_ROBOTS } from '@/lib/metadata'

const title = 'Atendimento em Corumbá e Ladário'
const description = 'Peça ajuda para encontrar ou anunciar um imóvel. A equipe recebe seu pedido e combina o próximo passo com você.'

export const metadata: Metadata = buildMetadata({
  path: '/atendimento',
  title,
  description,
  robots: NOINDEX_FOLLOW_ROBOTS,
  openGraph: { title, description },
  twitter: { title, description },
})

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> }

export default async function AtendimentoPage({ searchParams }: Props) {
  const params = await searchParams
  const source = getLeadSource(params.ref, params.utm_source)
  const reference = typeof params.imovel === 'string' && /^MB(?:\d{2}|[0-9A-F]{12})$/i.test(params.imovel)
    ? params.imovel.toUpperCase() : undefined
  const items = reference || typeof params.bairro === 'string' ? await getPublicSelection().catch(() => []) : []
  const item = reference ? items.find(i => i.code === reference) : undefined
  const visit = params.pedido === 'visita'
  const manualVisit = visit && params.imovel === undefined
  const preferences = searchPreferences(params, items)
  const ref = source ? '?ref=' + source : ''

  return (
    <section className="py-7 sm:py-10">
      <Container>
        <div className="mx-auto max-w-3xl">
          <p className="text-sm font-semibold text-azul-medio">{BROKER_SIGNATURE}</p>
          <h1 className="mt-2 text-3xl font-bold text-azul-escuro sm:text-4xl">{title}</h1>
          {item ? (
            <article className="mt-5 flex items-start gap-4 rounded-xl bg-cinza-50 p-3 sm:items-center sm:p-4">
              <Image src={item.cover} alt="" width={160} height={120} sizes="(min-width: 640px) 160px, 88px"
                className="aspect-square w-22 shrink-0 rounded-lg object-cover sm:aspect-4/3 sm:w-40" />
              <div>
                <p className="font-semibold text-azul-escuro">{item.code} · {formatPrice(item.price)}</p>
                <p className="my-1 text-sm leading-relaxed text-slate-700">{item.summary}</p>
                <Link className="inline-flex min-h-11 items-center text-sm font-semibold text-azul-medio underline"
                  prefetch={false} href={'/imovel/' + encodeURIComponent(item.slug) + ref}>Ver fotos e detalhes</Link>
              </div>
            </article>
          ) : (
            <p className="mt-3 leading-relaxed text-slate-700">
              {manualVisit ? 'Informe a referência do anúncio para pedir uma visita. A equipe vai confirmar o horário com você.' :
                params.imovel !== undefined ? 'Não foi possível confirmar essa oferta. Conte o que procura para receber outras opções.' : description}
            </p>
          )}
          {item ? (
            <LeadRequest key={item.code + String(visit)} context="selection" reference={item.code} visit={visit} />
          ) : (
            <LeadRequest key={JSON.stringify([manualVisit, preferences])} context="triage"
              visit={manualVisit} preferences={preferences} />
          )}

          <nav aria-label="Outras formas de atendimento" className="mt-5 flex flex-wrap gap-x-6 text-sm font-semibold text-azul-medio">
            <Link className="inline-flex min-h-11 items-center underline underline-offset-4"
              href={'/contato' + ref}>Outras formas de contato</Link>
            <Link className="inline-flex min-h-11 items-center underline underline-offset-4" prefetch={false}
              href={'/selecao/todos' + ref}>
              Ver imóveis disponíveis
            </Link>
          </nav>
        </div>
      </Container>
    </section>
  )
}
