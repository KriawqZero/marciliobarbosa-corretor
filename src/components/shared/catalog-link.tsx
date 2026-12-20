'use client'

import { Suspense, type ReactNode } from 'react'
import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import { getLeadSource } from '@/lib/lead-source'

type Props = {
  href: '/imoveis' | `/imoveis/${string}` | `/imovel/${string}` | '/guia-de-visita'
  className: string
  children: ReactNode
  prefetch?: boolean
  source?: string
}

function LinkFromSearch({ href, ...props }: Omit<Props, 'source'>) {
  const params = useSearchParams()
  const ref = getLeadSource(params.get('ref'), params.get('utm_source'))
  return <Link {...props} href={ref ? { pathname: href, query: { ref } } : href} />
}

// A home e as fichas mantêm o link no HTML em cache. Após a hidratação,
// só a origem conhecida acompanha o clique, sem cookies ou busca livre.
export function CatalogLink({ source, ...props }: Props) {
  const ref = getLeadSource(source, null)
  if (ref) return <Link {...props} href={{ pathname: props.href, query: { ref } }} />
  return (
    <Suspense fallback={<Link {...props} />}>
      <LinkFromSearch {...props} />
    </Suspense>
  )
}
