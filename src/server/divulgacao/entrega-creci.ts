import 'server-only'
import { timingSafeEqual } from 'node:crypto'
import type { Preview } from '@/lib/divulgacao'
import { readPreview } from './carteira'
import { verifyPhotos } from './fotos'
import { portalXml } from './portais'

const headers = {
  'Cache-Control': 'private, no-store',
  'X-Robots-Tag': 'noindex, nofollow',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
}

function authorized(segment: string) {
  const expected = process.env.CRECI_FEED_TOKEN
  const valid = /^[a-zA-Z0-9_-]{48,}$/
  if (process.env.PROMOTION_DISABLED === '1' || !expected || !valid.test(expected)) return false
  const token = segment.endsWith('.xml') ? segment.slice(0, -4) : segment
  return token.length === expected.length && valid.test(token) &&
    timingSafeEqual(Buffer.from(token), Buffer.from(expected))
}

type Read = (role: string) => Promise<Pick<Preview, 'items'>>

async function release(read: Read) {
  const preview = await read('corretor')
  const now = Date.now()
  const items = preview.items.filter(item => item.approvedForRelease === true &&
    item.state === 'aprovado' && item.status === 'disponivel' && item.siteVisible &&
    item.selected.includes('creci') && !item.blockers.length && !item.portalIssues.creci.length &&
    item.expiresAt !== null && Date.parse(item.expiresAt) > now)
  const stamp = JSON.stringify(items.map(i => [i.id, i.code, i.version, i.revision, i.expiresAt]))
  return { items, stamp, xml: portalXml('creci', items, { live: true }) }
}

export async function deliverCreci(segment: string, read: Read = readPreview, verify = verifyPhotos) {
  if (!authorized(segment)) return new Response(null, { status: 404, headers })
  try {
    const before = await release(read)
    await verify(before.items, 'creci')
    // Uma retirada, inclusão ou edição durante a validação invalida o arquivo inteiro.
    const after = await release(read)
    if (before.stamp !== after.stamp || before.xml !== after.xml) throw new Error('A carga mudou.')
    return new Response(after.xml, { headers: { ...headers, 'Content-Type': 'application/xml; charset=utf-8' } })
  } catch {
    // O próprio caminho é confidencial. Nunca registrar o pedido, a URL ou o erro bruto.
    return new Response(null, { status: 503, headers })
  }
}
