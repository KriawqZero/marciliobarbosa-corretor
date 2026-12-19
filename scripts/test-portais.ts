// node --import tsx scripts/test-portais.ts
// Dados sintéticos, sem banco, servidor, arquivos de saída ou solicitações de rede.
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { BROKER_CRECI, BROKER_SIGNATURE } from '../src/lib/constants'
import { channels, portals, type Kit } from '../src/lib/divulgacao'
import { portalIssues, portalXml } from '../src/server/divulgacao/portais'
import { invalidate, version, type Property } from '../src/server/divulgacao/versao'

const byChannel = (value: (name: string) => string) =>
  Object.fromEntries(Object.keys(channels).map(name => [name, value(name)])) as Kit['captions']

const sale: Kit = {
  id: 'privado-1', version: 'privado-v1', code: 'MB01', title: 'Casa de teste em Corumbá',
  purpose: 'venda', type: 'casa', city: 'Corumbá', neighborhood: 'Sul & Norte', cep: '79300-011',
  price: 250000, bedrooms: 3, bathrooms: 2, parkingSpaces: 0, siteVisible: true,
  totalArea: 220, builtArea: 80, usefulArea: 60, financing: 'desconhecido',
  photos: [
    ...Array.from({ length: 5 }, (_, i) => `https://example.invalid/${i}.jpg`),
    'https://example.invalid/0.jpg', 'https://example.invalid/5.png',
    'https://example.invalid/2.jpg?privado=1', 'https://privado:senha@example.invalid/3.jpg',
  ],
  captions: byChannel(name => `Prévia de ${name} & detalhes para revisão ]]> antes de qualquer envio.`),
  links: byChannel(name => `https://example.invalid/imovel/casa?utm_source=${name}&utm_medium=teste`),
}
const rent: Kit = {
  ...sale, id: 'privado-2', code: 'MB02', purpose: 'aluguel', price: 1234,
  type: 'apartamento', title: 'Apartamento de teste', financing: 'nao', siteVisible: false,
}
const batch = Array.from({ length: 40 }, (_, i) => ({ ...sale, id: `privado-${i}`, code: `REF${i}` }))
const rejected: Partial<Kit>[] = [
  { cep: '' }, { cep: '00000000' }, { city: 'Corumbá-MS' }, { neighborhood: 'A definir' },
  { type: 'rural' }, { type: 'comercial' }, { price: 0 }, { price: NaN }, { photos: [] },
  { title: 'Texto inválido \u0001' }, { code: '  ' }, { bedrooms: -2 },
]
const previews: string[] = []
for (const portal of portals) {
  assert.deepEqual(portalIssues(portal, sale), [])
  assert.deepEqual(portalIssues(portal, rent), [])
  assert.throws(() => portalXml(portal, []))
  assert.throws(() => portalXml(portal, [sale, { ...rent, code: sale.code }]))
  for (const changes of rejected) {
    const invalid = { ...batch[19], ...changes }
    assert.ok(portalIssues(portal, invalid).length, `${portal} aceitou ${Object.keys(changes)}`)
    assert.throws(() => portalXml(portal, batch.with(19, invalid)))
  }
  const all = portalXml(portal, batch)
  assert.equal(all.match(portal === 'creci' ? /<property>/g : /<Listing>/g)?.length, 40)
  const xml = portalXml(portal, [sale, rent])
  previews.push(xml)
  assert.equal(xml, portalXml(portal, [sale, rent]))
  assert.ok(xml.includes('PRÉVIA PRIVADA'))
  assert.ok(xml.includes(`Prévia de ${portal} & detalhes para revisão ]]]]><![CDATA[>`))
  assert.doesNotMatch(xml, /privado|undefined|<street_address>|latitude|longitude/i)
  assert.doesNotMatch(xml, /<Address>/)
  if (portal === 'creci') {
    assert.match(xml, /<reference_code>MB01<\/reference_code>/)
    assert.match(xml, /<type>M-2-T-1<\/type>/)
    assert.match(xml, /<type>M-1-T-1<\/type>/)
    assert.match(xml, /<show_map>0<\/show_map><show_address>0<\/show_address>/)
    assert.match(xml, /<sell_price>250000\.00<\/sell_price>/)
    assert.match(xml, /<rent_price>1234\.00<\/rent_price>/)
    assert.equal(xml.match(/<financing>/g)?.length, 1)
    assert.equal(xml.match(/<photo>/g)?.length, 12)
  } else {
    assert.equal(xml.includes('Homologação pendente'), portal === 'buskaza')
    assert.match(xml, /<ListPrice currency="BRL">250000<\/ListPrice>/)
    assert.match(xml, /<RentalPrice currency="BRL" period="Monthly">1234<\/RentalPrice>/)
    assert.match(xml, /<LivingArea unit="square metres">60<\/LivingArea>/)
    assert.match(xml, /<Location displayAddress="Neighborhood">/)
    assert.match(xml, /Sul &amp; Norte/)
    assert.ok(xml.includes(`utm_source=${portal}&amp;utm_medium=teste`))
    assert.equal(xml.match(/<DetailViewUrl>/g)?.length, 1)
    assert.equal(xml.match(/<Item /g)?.length, 10)
    assert.equal(xml.match(/primary="true"/g)?.length, 2)
  }
}

const vrOnly: Partial<Kit>[] = [
  { photos: sale.photos.slice(1, 5) }, { title: 'Curto' }, { usefulArea: null },
  { bedrooms: null }, { bathrooms: null }, { price: 250000.50 },
]
for (const changes of vrOnly) {
  const kit = { ...sale, ...changes }
  assert.deepEqual(portalIssues('creci', kit), [])
  assert.ok(portalIssues('zap', kit).length)
  assert.ok(portalIssues('buskaza', kit).length)
}
const lot: Kit = { ...sale, type: 'terreno', bedrooms: null, bathrooms: null, builtArea: null, usefulArea: null }
assert.doesNotMatch(portalXml('zap', [lot]), /LivingArea|Bedrooms|Bathrooms/)

const eligible = {
  ...sale, photos: sale.photos.slice(0, 2),
  captions: { ...sale.captions, creci: 'Imóvel com sala & quartos. Detalhe ]]> de teste.' },
}
const examples: [Kit['type'], string, string][] = [
  ['casa', 'Sobrado com terreno à venda na orla de Ladário', 'M-2-T-2'],
  ['comercial', 'Barracão comercial com pátio', 'M-3-T-1'],
  ['comercial', 'Prédio comercial à venda no Centro de Ladário', 'M-3-T-11'],
  ['comercial', 'Vende-se galpão comercial em Corumbá', 'M-3-T-6'],
  ['comercial', 'Sala comercial no Centro', 'M-3-T-15'],
  ['comercial', 'Salão comercial no Centro', 'M-3-T-16'],
  ['rural', 'Fazenda à venda no Pantanal', 'M-5-T-1'],
  ['rural', 'Chácara em Corumbá', 'M-5-T-2'],
  ['rural', 'Haras com área de pastagem', 'M-5-T-3'],
  ['rural', 'Rancho à venda em Albuquerque', 'M-5-T-4'],
  ['rural', 'SÍTIO PRODUTIVO À VENDA', 'M-5-T-5'],
  ['rural', 'Terreno rural com vista para o rio', 'M-5-T-6'],
]
for (const [type, title, subtype] of examples) {
  const item = { ...eligible, type, title }
  const feed = portalXml('creci', [item], { live: true })
  assert.ok(feed.includes(`<master_type>${subtype.slice(0, 3)}</master_type>`))
  assert.ok(feed.includes(`<type>${subtype}</type>`))
  assert.ok(feed.includes(`<creci>${BROKER_CRECI.replace(/\D/g, '')}-F</creci>`))
  assert.doesNotMatch(feed, /PRÉVIA|Conferir a inscrição|IMPORTAR|undefined/)
  assert.equal(feed.split(BROKER_SIGNATURE).length, 2)
  if (type !== 'casa') assert.ok(portalIssues('zap', item).some(issue => issue.includes('subtipo')))
  previews.push(feed)
}
const signed = { ...eligible, captions: { ...eligible.captions, creci: eligible.captions.creci + '\n' + BROKER_SIGNATURE } }
const hiddenArea = { ...eligible, totalArea: 0, builtArea: null, usefulArea: null }
assert.doesNotMatch(portalXml('creci', [hiddenArea], { live: true }), /total_area|useful_area|built_area/)
assert.equal(portalXml('creci', [signed]), portalXml('creci', [eligible], { live: false }))
assert.match(BROKER_SIGNATURE, /Corretor de Imóveis.*CRECI/i)
assert.match(portalXml('creci', [signed]), /PRÉVIA PRIVADA/)
assert.throws(() => portalXml('creci', [], { live: true }))
assert.throws(() => portalXml('creci', [sale], { live: true }), /fotos inválidas/)
assert.throws(() => portalXml('creci', [{ ...eligible, siteVisible: false }], { live: true }), /privada/)
for (const portal of ['zap', 'buskaza'] as const) {
  assert.throws(() => portalXml(portal, [sale], { live: true }), /Somente o CRECI/)
}
const unsafe: Partial<Kit>[] = [
  { type: 'comercial', title: 'Mercado à venda com prédio próprio' },
  { type: 'comercial', title: 'Loja próxima ao prédio comercial' },
  { type: 'comercial', title: 'Sobrado comercial e residencial' },
  { type: 'rural', title: 'Chácara ou sítio na zona rural' },
  { type: 'rural', title: 'Rancho e prédio comercial à venda' },
  { type: 'rural', title: 'Terreno ao lado de uma fazenda' },
  { type: 'casa', title: 'Sobrado ou casa para locação' },
  { type: 'casa', title: 'Sobrado e casa para locação' },
  { captions: { ...sale.captions, creci: 'A'.repeat(500) } },
  { cep: '' },
]
for (const changes of unsafe) {
  const candidate = { ...eligible, id: 'outro', code: 'MB02', ...changes }
  assert.ok(portalIssues('creci', candidate).length)
  assert.throws(() => portalXml('creci', [eligible, candidate], { live: true }))
}

// Verificação adicional de boa formação, sem carregar esquemas externos.
const parse = spawnSync('python3', ['-I', '-c', `
import sys, xml.etree.ElementTree as ET
for xml in sys.argv[1:]:
    root = ET.fromstring(xml)
    text = ''.join(root.itertext())
    assert 'Sul & Norte' in text and ']]>' in text
`, ...previews], { stdio: 'inherit', timeout: 5000 })
if (parse.error && 'code' in parse.error && parse.error.code === 'ENOENT') {
  console.warn('Python 3 ausente. A verificação adicional de boa formação foi pulada.')
} else {
  assert.ifError(parse.error)
  assert.equal(parse.status, 0)
}

// Simula a transação que revoga aprovações. Nenhum cliente de banco é criado.
async function testApproval() {
  const timestamps = { createdAt: new Date(0), updatedAt: new Date(0) }
  const item: Property = {
    ...sale, ...timestamps, city: 'corumba', citySlug: 'corumba', slug: 'casa-de-teste',
    shortDescription: 'Teste', longDescription: 'Teste', status: 'disponivel',
    priceSuffix: null, priceNote: null, featured: false, specialOpportunity: false,
    tags: [], whatsappMessage: '', coverImageUrl: sale.photos[0], hideArea: false,
    images: [{ ...timestamps, id: 'foto', propertyId: sale.id, src: sale.photos[0],
      alt: 'Capa', sortOrder: 0, width: 1200, height: 800, hidden: false }],
  }
  const approvedVersion = version(item)
  const updates: unknown[] = []
  const tx = { promotion: {
    findUnique: async () => ({ approvedVersion }),
    update: async ({ data }: { data: unknown }) => { updates.push(data) },
  } } as unknown as Parameters<typeof invalidate>[0]
  await invalidate(tx, item.id, { ...item, images: [{ ...item.images[0], id: 'foto-recriada' }] })
  assert.equal(updates.length, 0)
  const changes: Partial<Property>[] = [
    { price: item.price + 1 }, { status: 'vendido' }, { siteVisible: false },
    { coverImageUrl: sale.photos[1] }, { images: [] },
  ]
  for (const change of changes) await invalidate(tx, item.id, { ...item, ...change })
  await invalidate(tx, item.id)
  assert.equal(updates.length, changes.length + 1)
  for (const update of updates) {
    assert.ok(update && typeof update === 'object' && 'approvedVersion' in update && update.approvedVersion === null)
  }
}

testApproval()
  .then(() => console.log('Prévias privadas, XML do CRECI e invalidação de aprovações validados.'))
  .catch(error => { console.error(error); process.exitCode = 1 })
