// node --import tsx scripts/test-catalog-links.mjs
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { test } from 'node:test'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'

const require = createRequire(import.meta.url)
const navigation = require.resolve('next/navigation')
const previous = require.cache[navigation]
let query
require.cache[navigation] = {
  id: navigation, filename: navigation, loaded: true,
  exports: {
    ...require('next/navigation'),
    useSearchParams() {
      // Simula a suspensão durante a geração de HTML sem uma requisição.
      if (query === undefined) throw new Promise(() => {})
      return new URLSearchParams(query)
    },
  },
}
const { CatalogLink } = require('../src/components/shared/catalog-link.tsx')
if (previous) require.cache[navigation] = previous
else delete require.cache[navigation]

function render(search, source) {
  query = search
  return renderToStaticMarkup(createElement(CatalogLink, {
    href: '/imovel/casa', className: 'teste', source,
  }, 'Ver casa'))
}

test('O link da ficha continua no HTML sem JavaScript e sem parâmetros de busca', () => {
  assert.match(render(), /href="\/imovel\/casa">Ver casa<\/a>/)
  assert.match(render(undefined, 'grupo'), /href="\/imovel\/casa\?ref=grupo"/)
})

test('A origem reconhecida segue para a próxima ficha sem levar busca, identificador nem texto livre', () => {
  for (const [input, ref] of [
    ['ref=Reel&fbclid=pessoal&busca=texto', '?ref=reel'],
    ['ref=privado&utm_source=google-maps', '?ref=google-maps'],
    ['ref=meu-email&telefone=123', ''],
    ['', ''],
  ]) {
    assert.equal(render(input).match(/href="([^"]+)"/)?.[1], '/imovel/casa' + ref)
  }
})
