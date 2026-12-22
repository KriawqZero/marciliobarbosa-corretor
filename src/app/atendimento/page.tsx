import type { Metadata } from 'next'
import Link from 'next/link'
import { Container } from '@/components/layout/container'
import { LeadRequest } from '@/components/leads/lead-request'
import { BROKER_SIGNATURE } from '@/lib/constants'
import { getLeadSource } from '@/lib/lead-source'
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

  return (
    <section className="py-7 sm:py-10">
      <Container>
        <div className="mx-auto max-w-3xl">
          <p className="text-sm font-semibold text-azul-medio">{BROKER_SIGNATURE}</p>
          <h1 className="mt-2 text-3xl font-bold text-azul-escuro sm:text-4xl">{title}</h1>
          <p className="mt-3 leading-relaxed text-slate-700">{description}</p>

          <LeadRequest key={reference} context="triage" reference={reference} />

          <nav aria-label="Outras formas de atendimento" className="mt-5 flex flex-wrap gap-x-6 text-sm font-semibold text-azul-medio">
            <Link className="inline-flex min-h-11 items-center underline underline-offset-4"
              href="/contato">Outras formas de contato</Link>
            <Link className="inline-flex min-h-11 items-center underline underline-offset-4" prefetch={false}
              href={source ? `/imoveis?ref=${source}` : '/imoveis'}>
              Ver catálogo de imóveis
            </Link>
          </nav>
        </div>
      </Container>
    </section>
  )
}
