import { cache } from 'react'
import type { Metadata } from 'next'
import Image from 'next/image'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { Container } from '@/components/layout/container'
import { BROKER_SIGNATURE, PROPERTY_TYPE_LABEL, SITE_NAME } from '@/lib/constants'
import { formatPrice, isRealNeighborhood } from '@/lib/format'
import { buildMetadata, DEFAULT_SOCIAL_IMAGE, NOINDEX_FOLLOW_ROBOTS } from '@/lib/metadata'
import { cn } from '@/lib/utils'
import { getPublicSelection } from '@/server/divulgacao/selecao'

export const dynamic = 'force-dynamic'

type Props = { params: Promise<{ categoria: string }> }

const categorias = [
  { slug: 'casas', titulo: 'Casas e apartamentos', tipos: ['casa', 'apartamento'] },
  { slug: 'terrenos', titulo: 'Terrenos', tipos: ['terreno'] },
  { slug: 'comerciais', titulo: 'Imóveis comerciais', tipos: ['comercial'] },
  { slug: 'rurais', titulo: 'Imóveis rurais', tipos: ['rural'] },
  { slug: 'todos', titulo: 'Seleção de imóveis', tipos: Object.keys(PROPERTY_TYPE_LABEL) },
]

// Metadados e cartões usam a mesma leitura apenas durante esta requisição.
const selecao = cache(async (slug: string) => {
  const categoria = categorias.find(item => item.slug === slug)
  if (!categoria) notFound()
  const carteira = await getPublicSelection()
  const imoveis = carteira.filter(item => categoria.tipos.includes(item.type))
  const outras = categorias.filter(item =>
    item.slug !== slug && (item.slug !== 'todos' || imoveis.length < carteira.length) &&
    carteira.some(imovel => item.tipos.includes(imovel.type)))
  return { categoria, imoveis, outras }
})

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { categoria, imoveis } = await selecao((await params).categoria)
  const title = `${categoria.titulo} em Corumbá e Ladário, MS`
  const description = imoveis.length ? `Veja fotos e detalhes dos imóveis desta seleção. ${BROKER_SIGNATURE}` : BROKER_SIGNATURE
  const social = {
    title: `${title} | ${SITE_NAME}`,
    description,
    images: [imoveis[0]?.cover || DEFAULT_SOCIAL_IMAGE],
  }
  return buildMetadata({
    path: `/selecao/${categoria.slug}`,
    title,
    description,
    robots: NOINDEX_FOLLOW_ROBOTS,
    openGraph: social,
    twitter: social,
  })
}

export default async function SelecaoPage({ params }: Props) {
  const { categoria, imoveis, outras } = await selecao((await params).categoria)
  const unico = imoveis.length === 1

  return (
    <section className="py-7 lg:py-10">
      <Container>
        <div className="mb-6 flex flex-wrap items-end justify-between gap-3 border-b border-cinza-200 pb-5">
          <div>
            <p className="text-xs font-semibold uppercase tracking-widest text-azul-medio">Corumbá e Ladário · MS</p>
            <h1 className="mt-2 text-3xl font-bold text-azul-escuro sm:text-4xl">{categoria.titulo}</h1>
          </div>
          <div className="space-y-2">
            <p className="text-sm text-slate-700">{BROKER_SIGNATURE}</p>
            <Link href="/atendimento?ref=facebook" prefetch={false}
              className="inline-flex min-h-11 items-center rounded-lg bg-azul-escuro px-4 py-2 text-sm font-semibold text-white hover:bg-azul-medio">
              Pedir ajuda para escolher
            </Link>
          </div>
        </div>
        {!imoveis.length && <p className="py-5 text-slate-700">No momento, não há imóveis nesta seleção.</p>}
        <div className={cn('grid gap-6', !unico && 'sm:grid-cols-2', imoveis.length > 2 && 'lg:grid-cols-3')}>
          {imoveis.map((item, index) => {
            const local = isRealNeighborhood(item.neighborhood) ? `${item.neighborhood}, ${item.city}` : item.city
            return (
              <Link key={item.code} href={`/imovel/${encodeURIComponent(item.slug)}?ref=facebook`} prefetch={false}
                className={cn('group flex overflow-hidden rounded-xl border border-cinza-200 bg-white shadow-sm transition-shadow hover:shadow-md',
                  unico ? 'flex-col sm:flex-row' : 'flex-col')}>
                <div className={cn('relative aspect-4/3 overflow-hidden bg-cinza-50', unico && 'sm:w-1/2')}>
                  <Image src={item.cover} fill alt={`Imóvel ${item.code} em ${local}`}
                    sizes={imoveis.length > 2 ? '(min-width: 1024px) 33vw, (min-width: 640px) 50vw, 100vw' : '(min-width: 640px) 50vw, 100vw'}
                    loading={index === 0 ? 'eager' : 'lazy'} fetchPriority={index === 0 ? 'high' : 'auto'}
                    className="object-cover" />
                </div>
                <div className={cn('flex flex-1 flex-col gap-2 p-5', unico && 'sm:justify-center sm:p-8')}>
                  <p className="text-xs font-semibold tracking-wider text-azul-medio">Ref. {item.code}</p>
                  <h2 className="text-lg font-semibold leading-snug text-azul-escuro">{item.summary || local}</h2>
                  <div className={cn('pt-3', !unico && 'mt-auto')}>
                    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-cinza-200 pt-3">
                      <span className="text-xl font-bold tabular-nums text-azul-escuro">{formatPrice(item.price)}</span>
                      <span className="text-sm font-semibold text-azul-medio group-hover:underline">Ver imóvel <span aria-hidden="true">→</span></span>
                    </div>
                  </div>
                </div>
              </Link>
            )
          })}
        </div>
        <nav className="mt-8 flex flex-wrap items-center justify-between gap-5 rounded-xl bg-azul-escuro p-5 text-white sm:p-7" aria-label="Outros imóveis">
          {!!outras.length && (
            <div>
              <h2 className="text-xl font-semibold">Outras seleções</h2>
              <div className="mt-1 flex flex-wrap gap-x-5">
                {outras.map(item => (
                  <Link key={item.slug} href={`/selecao/${item.slug}`} prefetch={false}
                    className="inline-flex min-h-11 items-center text-sm font-medium text-dourado-claro hover:underline focus-visible:outline-white">
                    {item.slug === 'todos' ? 'Toda a seleção' : item.titulo}
                  </Link>
                ))}
              </div>
            </div>
          )}
          <Link href="/imoveis?ref=facebook" prefetch={false}
            className="inline-flex min-h-11 items-center rounded-lg bg-white px-4 py-2 text-sm font-semibold text-azul-escuro hover:bg-dourado-claro focus-visible:outline-white">
            Ver todos os imóveis
          </Link>
        </nav>
      </Container>
    </section>
  )
}
