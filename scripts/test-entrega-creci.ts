// node --conditions=react-server --import tsx scripts/test-entrega-creci.ts
import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { channels, type Listing } from '../src/lib/divulgacao'

const forChannels = (text: string) =>
  Object.fromEntries(Object.keys(channels).map(key => [key, text])) as Listing['captions']
const item: Listing = {
  id: 'privado', code: 'MB001', title: 'Casa em Corumbá', city: 'Corumbá', neighborhood: 'Centro',
  type: 'casa', purpose: 'venda', price: 200000, totalArea: 220, builtArea: 80, usefulArea: null,
  bedrooms: 2, bathrooms: 1, parkingSpaces: 0, financing: 'desconhecido', cep: '79300011',
  photos: ['https://example.invalid/foto.jpg'], photoOptions: [], siteVisible: true,
  captions: forChannels('Casa à venda em Corumbá.'), links: forChannels('https://example.invalid/casa'),
  version: 'versao-1', revision: 2, details: 'anotação confidencial', status: 'disponivel',
  state: 'aprovado', approvedForRelease: true, releaseSummary: 'nota confidencial', selected: ['creci'], reminder: false,
  approvedAt: new Date().toISOString(), expiresAt: new Date(Date.now() + 86_400_000).toISOString(),
  blockers: [], warnings: [], tasks: [], history: [], portalIssues: { creci: [], buskaza: [], zap: [] },
}

async function check(response: Response, status: number) {
  assert.equal(response.status, status)
  assert.equal(response.headers.get('Cache-Control'), 'private, no-store')
  assert.match(response.headers.get('X-Robots-Tag') || '', /noindex/)
  assert.equal(response.headers.get('Referrer-Policy'), 'no-referrer')
  const body = await response.text()
  if (status !== 200) assert.equal(body, '')
  else assert.match(response.headers.get('Content-Type') || '', /^application\/xml/)
  return body
}

async function test() {
  // Isola o ensaio inclusive quando o shell já tem variáveis de produção.
  delete process.env.DATABASE_URL
  delete process.env.PROMOTION_DISABLED
  delete process.env.CRECI_FEED_TOKEN
  const { deliverCreci } = await import('../src/server/divulgacao/entrega-creci')
  const { GET } = await import('../src/app/api/integracoes/creci/[token]/route')
  const token = randomBytes(36).toString('base64url')
  const url = token + '.xml'
  const fail = async () => { throw new Error('falha confidencial') }
  const ok = async () => {}
  const params = Promise.resolve({ token: url })
  await check(await GET(new Request('https://example.invalid/'), { params }), 404)
  for (const bad of [token.slice(1), token + '=', token + '/', token + '.xml']) {
    process.env.CRECI_FEED_TOKEN = bad
    await check(await deliverCreci(bad, fail, fail), 404)
  }
  process.env.CRECI_FEED_TOKEN = token
  process.env.PROMOTION_DISABLED = '1'
  await check(await deliverCreci(url, fail, fail), 404)
  delete process.env.PROMOTION_DISABLED
  for (const bad of ['', token.slice(1), url + '.xml', token + '.json', randomBytes(36).toString('base64url')]) {
    await check(await deliverCreci(bad, fail, fail), 404)
  }

  const excluded: Partial<Listing>[] = [
    { approvedForRelease: false }, { approvedForRelease: undefined }, { state: 'revisar' },
    { siteVisible: false }, { blockers: ['pendência'] }, { status: 'vendido' }, { selected: ['facebook'] },
    { portalIssues: { ...item.portalIssues, creci: ['pendência'] } },
    { expiresAt: null }, { expiresAt: 'inválido' }, { expiresAt: new Date(0).toISOString() },
  ]
  const skipped = excluded.map((change, i) => ({ ...item, id: 'oculto' + i, code: 'REM' + i, ...change }))
  const reads: string[] = []
  const response = await deliverCreci(url, async role => {
    reads.push(role)
    return { items: [item, ...skipped] }
  }, async (items, portal) => {
    assert.deepEqual(items, [item])
    assert.equal(portal, 'creci')
    reads.push('fotos')
  })
  assert.deepEqual(reads, ['corretor', 'fotos', 'corretor'])
  const xml = await check(response, 200)
  assert.match(xml, /<reference_code>MB001<\/reference_code>/)
  assert.doesNotMatch(xml, /REM|PRÉVIA|confidencial|privado|versao-1/)
  assert.ok(!xml.includes(token))
  const read = async () => ({ items: [item] })
  assert.equal(await check(await deliverCreci(token, read, ok), 200), xml)
  // O verificador real rejeita o domínio de teste antes de qualquer tentativa de rede.
  await check(await deliverCreci(token, read), 503)

  const other = { ...item, id: 'outro', code: 'MB002' }
  await check(await deliverCreci(url, fail, ok), 503)
  await check(await deliverCreci(url, async () => ({ items: skipped }), ok), 503)
  await check(await deliverCreci(url, async () => ({ items: [item, other] }), fail), 503)
  await check(await deliverCreci(url, async () => ({ items: [item, { ...other, cep: '' }] }), ok), 503)
  const changes: Partial<Listing>[] = [
    ...excluded, { version: 'v2' }, { revision: 3 }, { id: 'mudou' }, { price: 240000 },
    { photos: ['https://example.invalid/nova.jpg'] },
  ]
  const cases = [null, [item], [item, other, { ...other, id: 'novo', code: 'MB003' }],
    ...changes.map(change => [item, { ...other, ...change }])]
  for (const items of cases) {
    let first = true
    await check(await deliverCreci(url, async () => {
      if (!first) return items ? { items } : fail()
      first = false
      return { items: [item, other] }
    }, ok), 503)
  }
}

test()
  .then(() => console.log('Entrega do CRECI validada sem banco, rede ou publicação.'))
  .catch(error => { console.error(error); process.exitCode = 1 })
