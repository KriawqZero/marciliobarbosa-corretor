import 'server-only'
import { cache } from 'react'
import { readPreview } from './carteira'
import { propertyLabel } from '@/lib/divulgacao'

// Nunca enviar a carteira administrativa, pendências ou contatos à página pública.
export const getPublicSelection = cache(async () => {
  if (process.env.PROMOTION_DISABLED === '1') return []
  const { items } = await readPreview('public')
  return items.filter(item => item.approvedForRelease && item.state === 'aprovado' && item.siteVisible &&
    item.selected.includes('facebook') && !item.blockers.length && item.photos.length && item.purpose === 'venda')
    .map(item => ({
      code: item.code,
      slug: decodeURIComponent(new URL(item.links.facebook).pathname.split('/').at(-1)!),
      type: item.type, price: item.price, city: item.city, neighborhood: item.neighborhood,
      summary: item.releaseSummary || propertyLabel(item) + ' à venda · ' + item.neighborhood + ', ' + item.city + ' (MS)',
      cover: item.photos[0],
    })).sort((a, b) => a.price - b.price)
})
