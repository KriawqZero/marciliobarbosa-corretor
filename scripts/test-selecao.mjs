// node --import tsx scripts/test-selecao.mjs
// A fronteira do teste é a lista pública já aprovada. Sem banco ou rede.
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { test } from 'node:test'
import { renderToStaticMarkup } from 'react-dom/server'
import { filterSelection, searchPreferences } from '../src/lib/filtros-selecao.ts'
import { DEFAULT_SOCIAL_IMAGE } from '../src/lib/metadata.ts'

const items = [
  { code: 'MB01', price: 50000, city: 'Ladário', neighborhood: 'Centro', type: 'terreno' },
  { code: 'MB02', price: 70000, city: 'Ladário', neighborhood: 'Centro', type: 'casa' },
  { code: 'MB03', price: 80000, city: 'Corumbá', neighborhood: 'Bairro Santo Antônio', type: 'casa' },
  { code: 'MB04', price: 90000, city: 'Corumbá', neighborhood: 'Centro Corumbá', type: 'casa' },
  { code: 'MB05', price: 120000, city: 'Corumbá', neighborhood: 'Centro', type: 'casa' },
].map(item => ({ ...item, slug: 'teste-' + item.code, cover: '/' + item.code + '.jpg', summary: 'Exemplo ' + item.code }))

const require = createRequire(import.meta.url)
const selection = require.resolve('../src/server/divulgacao/selecao.ts')
require.cache[selection] = {
  id: selection, filename: selection, loaded: true,
  exports: { getPublicSelection: async () => items },
}
const page = require('../src/app/selecao/[categoria]/page.tsx')
const atendimento = require('../src/app/atendimento/page.tsx')
delete require.cache[selection]

function enableSyntheticForm(t) {
  // Simula o estado após /api/leads/status habilitar o formulário. A renderização
  // no servidor não roda efeitos, não consulta o status real nem envia pedidos.
  const react = require('react')
  const useState = react.useState
  t.mock.method(react, 'useState', (initial = 'facebook') => useState(initial))
}

async function form(search) {
  return renderToStaticMarkup(await atendimento.default({ searchParams: Promise.resolve(search) }))
}

async function render(search, categoria = 'casas') {
  const props = { params: Promise.resolve({ categoria }), searchParams: Promise.resolve(search) }
  const metadata = await page.generateMetadata(props)
  const html = renderToStaticMarkup(await page.default(props))
  return { metadata, html }
}

test('Combina cidade, variações de bairro e teto inclusivo sem alterar a ordem', () => {
  const result = filterSelection(items, { cidade: 'corumba', bairro: 'Centro', ate: '90.000' })
  assert.deepEqual(result.matches, [items[3]])
  assert.equal(result.filters.toString(), 'cidade=corumba&bairro=centro&ate=90000')
  assert.deepEqual(filterSelection(items, { bairro: 'santo-antonio' }).matches, [items[2]])
  assert.deepEqual(filterSelection(items, { cidade: 'Ladário' }).matches, items.slice(0, 2))
  assert.deepEqual(filterSelection(items, {}).matches, items)
})

test('Não abre outros bairros ao acessar um link desatualizado ou com preço inválido', () => {
  for (const params of [
    { bairro: 'fora-da-selecao' }, { cidade: 'outra' }, { ate: '0' },
    { ate: '80.00' }, { ate: '-50000' }, { ate: '1e6' }, { ate: '30000000000' },
  ]) {
    const result = filterSelection(items, params)
    assert.equal(result.invalid, true)
    assert.deepEqual(result.matches, [])
  }
  const result = filterSelection(items.filter(item => item.code !== 'MB03'), { bairro: 'santo-antonio' })
  assert.deepEqual(result.matches, [])
})

test('Cartões, visita e prévia usam os mesmos resultados, sem propagar parâmetros privados', async () => {
  const { metadata, html } = await render({
    cidade: 'Corumbá', bairro: 'santo-antonio', ate: '80000',
    ref: 'privado', utm_source: 'Grupo', fbclid: 'identificador-privado',
  })
  assert.equal(metadata.robots.index, false)
  assert.equal(metadata.alternates.canonical, '/selecao/casas')
  assert.deepEqual(metadata.openGraph.images, ['/MB03.jpg'])
  assert.deepEqual(metadata.twitter.images, ['/MB03.jpg'])
  assert.equal(new URL(metadata.openGraph.url).search, '?cidade=corumba&bairro=santo-antonio&ate=80000')
  assert.doesNotMatch(html + JSON.stringify(metadata), /privado|MB0[1245]/)
  assert.match(html, /href="\/imovel\/teste-MB03\?ref=grupo"/)
  assert.match(html, /href="\/atendimento\?ref=grupo&amp;imovel=MB03&amp;pedido=visita"/)
  assert.match(html, /href="\/atendimento\?ref=grupo&amp;tipo=casa&amp;cidade=corumba&amp;bairro=santo-antonio&amp;ate=80000"/)
  assert.match(html, /Copiar link da seleção/)
})

test('Busca vazia oferece outra saída e evita exibir capa fora da faixa', async () => {
  const { metadata, html } = await render({ ate: '50000', ref: 'facebook' })
  assert.deepEqual(metadata.openGraph.images, [DEFAULT_SOCIAL_IMAGE])
  assert.doesNotMatch(html, /<article|pedido=visita|Copiar link da seleção/)
  assert.match(html, /Limpar filtros/)
  assert.equal(html.match(/href="\/atendimento\?ref=facebook&amp;tipo=casa&amp;ate=50000"/g)?.length, 2)
})

test('Links diretos não são atribuídos ao Facebook e só a categoria escolhida é exibida', async () => {
  const { html } = await render({}, 'terrenos')
  assert.match(html, /href="\/atendimento\?ref=site&amp;imovel=MB01&amp;pedido=visita"/)
  assert.doesNotMatch(html, /ref=facebook|MB0[2345]/)
})

test('Visita por código manual só exige referência ao pedir visita', async t => {
  enableSyntheticForm(t)
  const general = await form({ ref: 'facebook' })
  assert.match(general, /<option value="visita">Quero visitar um imóvel/)
  assert.match(general, /<option value="busca" selected=""/)
  assert.doesNotMatch(general.match(/<input[^>]*name="reference"[^>]*>/)[0], /required/)
  const visit = await form({ ref: 'facebook', pedido: 'visita' })
  assert.match(visit, /<option value="visita" selected=""/)
  assert.match(visit.match(/<input[^>]*name="reference"[^>]*>/)[0], /required/)
  assert.match(visit, /Solicitar visita/)
  assert.doesNotMatch(visit, /Não foi possível confirmar/)
})

test('Só a oferta ativa preenche uma visita direta', async t => {
  enableSyntheticForm(t)
  const active = await form({ ref: 'facebook', pedido: 'visita', imovel: 'mb03' })
  assert.match(active, /MB03 ·/)
  assert.match(active, /Solicitar visita/)
  assert.doesNotMatch(active, /name="reference"/)
  for (const imovel of ['MB99', 'texto-privado', ['MB01', 'MB02']]) {
    const stale = await form({ pedido: 'visita', imovel })
    assert.match(stale, /Não foi possível confirmar/)
    assert.doesNotMatch(stale, /MB99|texto-privado|Solicitar visita/)
  }
})

test('A busca chega editável ao atendimento sem inventar um preço mínimo', async t => {
  enableSyntheticForm(t)
  const { html } = await render({ cidade: 'corumba', bairro: 'santo-antonio', ate: '72.500', ref: 'grupo' })
  const href = html.match(/href="(\/atendimento\?[^"]+)"/)[1].replaceAll('&amp;', '&')
  const params = Object.fromEntries(new URL(href, 'https://example.org').searchParams)
  const result = await form(params)
  assert.match(result, /value="casa" selected=""/)
  assert.match(result, /value="corumba" selected=""/)
  assert.match(result, /Tenho interesse no bairro Santo Antônio\. Meu limite é R\$\s72\.500\./)
  assert.doesNotMatch(result, /value="ate150" selected=""/)
  assert.match(await form({ ate: '150000' }), /value="ate150" selected=""/)
  assert.deepEqual(searchPreferences(params, items).districtCodes, ['MB03'])
})

test('Dados livres, telefones, chaves desconhecidas e bairros que saíram não entram no atendimento', async () => {
  const search = {
    cidade: 'constructor', tipo: '__proto__', bairro: 'texto-privado', ate: '999888777',
    ref: 'privado', phone: '999888777', message: 'texto-privado', budget: 'ate150',
  }
  const { html } = await render(search, 'todos')
  assert.deepEqual(html.match(/href="\/atendimento[^"]*"/g), Array(2).fill('href="/atendimento?ref=site"'))
  assert.deepEqual(searchPreferences(search, items), {})
  assert.deepEqual(searchPreferences({ bairro: 'santo-antonio' }, []), {})
  assert.deepEqual(searchPreferences({ bairro: 'santo-antonio', tipo: 'terreno' }, items), { kind: 'terreno' })
  assert.deepEqual(searchPreferences({ cidade: ['corumba'], tipo: ['casa'], ate: ['150000'] }, items), {})
})
