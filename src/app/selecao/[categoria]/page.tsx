import { cache } from 'react'
import type { Metadata } from 'next'
import Image from 'next/image'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { Container } from '@/components/layout/container'
import { BROKER_SIGNATURE, CITIES, PROPERTY_TYPE_LABEL, SITE_NAME } from '@/lib/constants'
import { filterSelection, pricePattern, selectionHelpHref } from '@/lib/filtros-selecao'
import { formatPrice, isRealNeighborhood } from '@/lib/format'
import { buildMetadata, DEFAULT_SOCIAL_IMAGE, getAbsoluteUrl, NOINDEX_FOLLOW_ROBOTS } from '@/lib/metadata'
import { cn, slugify } from '@/lib/utils'
import { getPublicSelection } from '@/server/divulgacao/selecao'
import { CopiarLink } from './copiar-link'

export const dynamic = 'force-dynamic'

type Props = {
  params: Promise<{ categoria: string }>
  searchParams: Promise<Record<string, string | string[] | undefined>>
}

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

async function resultado({ params, searchParams }: Props) {
  const { categoria, imoveis, outras } = await selecao((await params).categoria)
  const filtered = filterSelection(imoveis, await searchParams)
  const path = `/selecao/${categoria.slug}`
  const sharePath = filtered.filters.size ? `${path}?${filtered.filters}` : path
  const tipos = categoria.tipos.length === 1 ? categoria.tipos : [...new Set(imoveis.map(item => item.type))]
  const tipo = categoria.slug !== 'todos' && tipos.length === 1 ? tipos[0] : undefined
  const helpHref = selectionHelpHref(filtered, tipo)
  return { categoria, outras, total: imoveis.length, path, sharePath, helpHref, ...filtered }
}

export async function generateMetadata(props: Props): Promise<Metadata> {
  const { categoria, city, district, maxPrice, matches, path, sharePath } = await resultado(props)
  const location = [district, city || 'Corumbá e Ladário', 'MS'].filter(Boolean).join(', ')
  const title = `${categoria.titulo} em ${location}${maxPrice ? ' até ' + formatPrice(maxPrice) : ''}`
  const description = matches.length ? `Veja fotos e detalhes dos imóveis desta seleção. ${BROKER_SIGNATURE}` : BROKER_SIGNATURE
  const social = {
    title: `${title} | ${SITE_NAME}`,
    description,
    images: [matches[0]?.cover || DEFAULT_SOCIAL_IMAGE],
  }
  return buildMetadata({
    path,
    title,
    description,
    robots: NOINDEX_FOLLOW_ROBOTS,
    openGraph: { ...social, url: getAbsoluteUrl(sharePath) },
    twitter: social,
  })
}

const field = 'mt-1 block min-h-11 w-full rounded-lg border border-slate-300 bg-white px-2 text-base font-normal text-azul-escuro'

export default async function SelecaoPage(props: Props) {
  const { categoria, outras, total, path, helpHref, filters, source, city, districts, district, maxPrice, invalid, matches: imoveis } =
    await resultado(props)
  const unico = imoveis.length === 1
  const ref = `?ref=${source}`
  const url = getAbsoluteUrl(path + ref + (filters.size ? '&' + filters : ''))

  return (
    <section className="py-5 lg:py-10">
      <Container>
        <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-1 border-b border-cinza-200 pb-3">
          <div>
            <p className="text-sm font-semibold text-azul-medio">Corumbá e Ladário · MS</p>
            <h1 className="mt-1 text-3xl font-bold text-azul-escuro sm:text-4xl">{categoria.titulo}</h1>
            <p className="mt-1 text-sm text-slate-700">{BROKER_SIGNATURE}</p>
          </div>
          <Link href={helpHref} prefetch={false}
            className="inline-flex min-h-11 items-center text-sm font-semibold text-azul-medio underline underline-offset-4">
            Pedir ajuda para escolher
          </Link>
        </div>
        {total > 0 && (
          <form key={url} role="search" aria-label="Filtrar a seleção" method="get" action={path}
            className="mt-4 grid grid-cols-2 items-end gap-3 text-sm font-medium text-azul-escuro md:grid-cols-[1fr_1.4fr_1fr_auto]">
            <input type="hidden" name="ref" value={source} />
            <label className="min-w-0">Cidade
              <select name="cidade" defaultValue={city ? slugify(city) : ''} className={field}>
                <option value="">Todas</option>
                {CITIES.map(name => <option key={name} value={slugify(name)}>{name}</option>)}
              </select>
            </label>
            <label className="min-w-0">Bairro
              <select name="bairro" defaultValue={district ? slugify(district) : ''} className={field}>
                <option value="">Todos</option>
                {districts.map(name => <option key={name} value={slugify(name)}>{name}</option>)}
              </select>
            </label>
            <label className="min-w-0">Preço até (R$)
              <input name="ate" inputMode="numeric" pattern={pricePattern} maxLength={11}
                title="Informe o preço em reais, sem centavos. Exemplo 280.000"
                placeholder="Sem limite" defaultValue={maxPrice?.toLocaleString('pt-BR')} className={field} />
            </label>
            <button className="min-h-11 cursor-pointer rounded-lg bg-azul-escuro px-4 font-semibold text-white hover:bg-azul-medio">
              Filtrar
            </button>
          </form>
        )}
        <div className="my-2 flex flex-wrap items-center justify-between gap-x-4 text-sm">
          <p className="inline-flex min-h-11 items-center gap-3 text-slate-700">
            <strong>{imoveis.length} {unico ? 'imóvel' : 'imóveis'}</strong>
            {(filters.size > 0 || invalid) && (
              <Link href={path + ref} prefetch={false} className="inline-flex min-h-11 items-center text-azul-medio underline">
                Limpar filtros
              </Link>
            )}
          </p>
          {imoveis.length > 0 && <CopiarLink key={url} url={url} />}
        </div>
        {!imoveis.length && (
          <div className="bg-cinza-50 p-5 text-slate-700">
            <p>{!total ? 'No momento, não há imóveis nesta seleção.' : invalid
              ? 'Um dos filtros não está disponível. Confira a localização e o preço e tente de novo.'
              : 'Nenhum imóvel corresponde a esses filtros. Experimente outro bairro ou uma faixa de preço maior.'}</p>
            <Link href={helpHref} prefetch={false}
              className="inline-flex min-h-11 items-center font-semibold text-azul-medio underline">
              Contar à equipe o que procuro
            </Link>
          </div>
        )}
        <div className={cn('grid gap-6', !unico && 'sm:grid-cols-2', imoveis.length > 2 && 'lg:grid-cols-3')}>
          {imoveis.map((item, index) => {
            const local = isRealNeighborhood(item.neighborhood) ? `${item.neighborhood}, ${item.city}` : item.city
            return (
              <article key={item.code}
                className={cn('relative flex overflow-hidden rounded-xl border border-cinza-200 bg-white hover:border-azul-medio focus-within:ring-2 focus-within:ring-azul-medio',
                  unico ? 'flex-col sm:flex-row' : 'flex-col')}>
                <div className={cn('relative aspect-4/3 overflow-hidden bg-cinza-50', unico && 'sm:w-1/2')}>
                  <Image src={item.cover} fill alt={`Imóvel ${item.code} em ${local}`}
                    sizes={imoveis.length > 2 ? '(min-width: 1024px) 33vw, (min-width: 640px) 50vw, 100vw' : '(min-width: 640px) 50vw, 100vw'}
                    loading={index === 0 ? 'eager' : 'lazy'} fetchPriority={index === 0 ? 'high' : 'auto'}
                    className="object-cover" />
                </div>
                <div className={cn('flex flex-1 flex-col gap-2 p-4', unico && 'sm:justify-center sm:p-8')}>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xl font-bold tabular-nums text-azul-escuro">{formatPrice(item.price)}</span>
                    <span className="text-sm font-medium text-azul-medio">Ref. {item.code}</span>
                  </div>
                  <h2 className="text-lg font-semibold leading-snug text-azul-escuro">{item.summary || local}</h2>
                  <div className={cn('flex flex-wrap items-center justify-between gap-2 pt-2 text-sm font-semibold', !unico && 'mt-auto')}>
                    <Link href={`/imovel/${encodeURIComponent(item.slug)}${ref}`} prefetch={false}
                      className="inline-flex min-h-11 items-center text-azul-medio after:absolute after:inset-0 hover:underline">
                      Ver imóvel<span className="sr-only"> {item.code}</span>
                    </Link>
                    <Link href={`/atendimento${ref}&imovel=${encodeURIComponent(item.code)}&pedido=visita`} prefetch={false}
                      className="relative inline-flex min-h-11 items-center rounded-lg bg-azul-escuro px-4 text-white hover:bg-azul-medio">
                      Pedir visita<span className="sr-only"> ao imóvel {item.code}</span>
                    </Link>
                  </div>
                </div>
              </article>
            )
          })}
        </div>
        <nav className="mt-8 flex flex-wrap items-center justify-between gap-5 rounded-xl bg-azul-escuro p-5 text-white sm:p-7" aria-label="Outros imóveis">
          {!!outras.length && (
            <div>
              <h2 className="text-xl font-semibold">Outras seleções</h2>
              <div className="mt-1 flex flex-wrap gap-x-5">
                {outras.map(item => (
                  <Link key={item.slug} href={`/selecao/${item.slug}${ref}`} prefetch={false}
                    className="inline-flex min-h-11 items-center text-sm font-medium text-dourado-claro hover:underline focus-visible:outline-white">
                    {item.slug === 'todos' ? 'Toda a seleção' : item.titulo}
                  </Link>
                ))}
              </div>
            </div>
          )}
          <Link href={`/imoveis${ref}`} prefetch={false}
            className="inline-flex min-h-11 items-center rounded-lg bg-white px-4 py-2 text-sm font-semibold text-azul-escuro hover:bg-dourado-claro focus-visible:outline-white">
            Ver todos os imóveis
          </Link>
        </nav>
      </Container>
    </section>
  )
}
