// node --import tsx --test scripts/test-guia-de-visita.mjs
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { test } from 'node:test'
import { renderToStaticMarkup } from 'react-dom/server'
import { getAbsoluteUrl } from '../src/lib/metadata.ts'

// A folha para impressão é carregada pelo Next e não pelo Node.
const require = createRequire(import.meta.url)
const css = require.resolve('../src/app/guia-de-visita/impressao.css')
require.cache[css] = { id: css, filename: css, loaded: true, exports: {} }
const { default: Guia, metadata } = require('../src/app/guia-de-visita/page.tsx')
delete require.cache[css]

async function render(params = {}) {
  return renderToStaticMarkup(await Guia({ searchParams: Promise.resolve(params) }))
}

test('Guia indexável com URL canônica única e roteiro presente no HTML inicial', async () => {
  const html = await render()
  assert.equal(metadata.robots.index, true)
  assert.equal(metadata.alternates.canonical, '/guia-de-visita')
  assert.equal(metadata.openGraph.url, getAbsoluteUrl('/guia-de-visita'))
  assert.match(html, /<h1[^>]*>[^<]*Corumbá e Ladário<\/h1>/)
  assert.match(html, /BreadcrumbList/)
  assert.match(html, /Sol da tarde e calor/)
  assert.match(html, /O que perguntar ao corretor/)
  assert.match(html, /Na visita ao terreno/)
  assert.equal(html.match(/type="checkbox"/g)?.length, 12)
  assert.match(html, /Imprimir/)
  assert.match(html, /type="reset"/)
  assert.doesNotMatch(html, /<form[^>]* action=|<input[^>]* name=|\/imovel\/|R\$|MB\d+/)
})

test('Casas, terrenos e atendimento levam só a origem reconhecida', async () => {
  for (const [params, ref] of [
    [{}, 'site'],
    [{ ref: 'GrUpO', utm_source: 'facebook' }, 'grupo'],
    [{ ref: 'invalido', utm_source: 'Google' }, 'google'],
    [{ ref: ['invalido', 'grupo'], imovel: 'MB99', utm_source: 'dados-pessoais', fbclid: 'privado' }, 'site'],
  ]) {
    const html = await render(params)
    for (const path of ['/selecao/casas', '/selecao/terrenos', '/atendimento']) {
      assert.ok(html.includes('href="' + path + '?ref=' + ref + '"'))
    }
    assert.doesNotMatch(html, /invalido|utm_source|dados-pessoais|MB99|fbclid|privado/)
  }
})
