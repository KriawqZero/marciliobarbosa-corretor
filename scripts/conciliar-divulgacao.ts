// A planilha particular e as credenciais ficam fora do repositório.
import 'dotenv/config'
import { readFile } from 'node:fs/promises'
import assert from 'node:assert/strict'
import { PrismaPg } from '@prisma/adapter-pg'
import { PrismaClient } from '../src/generated/prisma/client'
import { gallery, version } from '../src/server/divulgacao/versao'

const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }) })
async function reconcile() {
  const rows: {ref:string, link:string, preco:number, conferir:string, hiddenPhotos:string[], selectedPhotos:string[]}[] = JSON.parse(await readFile(process.argv[2], 'utf8'))
  assert.equal(rows.length, 40)
  // Divergências verificadas em 19/12 entre o levantamento e site/API.
  const revisados: Record<string, [number, number]> = {
    MB09: [560000, 480000], MB12: [270000, 160000], MB21: [560000, 450000],
    MB30: [300000, 280000], MB33: [420000, 385000],
  }
  const apply = process.argv[3] === '--apply'
  await db.$transaction(async tx => {
    const all = await tx.property.findMany({ include: gallery })
    const ids = new Set<string>()
    let count = 0
    for (const row of rows) {
      assert.match(row.ref, /^MB(0[1-9]|[1-3][0-9]|40)$/)
      const item = all.find(p => row.link === 'https://marciliobarbosacorretor.com.br/imovel/' + p.slug)
      assert(item && !ids.has(item.id), 'Ficha divergente em ' + row.ref)
      const difference = item.price !== row.preco
      if (difference) assert.deepEqual([row.preco, item.price], revisados[row.ref])
      const note = difference ? 'Preço no levantamento inicial de R$ ' + row.preco.toLocaleString('pt-BR') +
        '. Confirme o valor atual da ficha. ' + row.conferir : row.conferir
      const { hiddenPhotos, selectedPhotos } = row
      const sources = [item.coverImageUrl, ...item.images.map(image => image.src)]
      const reviewed = [...hiddenPhotos, ...selectedPhotos]
      assert(selectedPhotos.length <= 6 && new Set(reviewed).size === reviewed.length && reviewed.every(src => sources.includes(src)),
        'Conferir as fotos de ' + row.ref)
      ids.add(item.id)
      const existing = await tx.promotion.findFirst({ where: { OR: [{ propertyId: item.id }, { code: row.ref }] } })
      if (existing) {
        assert(existing.code === row.ref && existing.propertyId === item.id, 'Código em uso')
        continue
      }
      if (apply) await tx.promotion.create({ data: { propertyId: item.id, code: row.ref, initialSlug: item.slug,
        initialVersion: version(item), initialNote: note, hiddenPhotos, selectedPhotos } })
      count++
    }
    assert.equal(new Set(rows.map(r => r.ref)).size, rows.length)
    console.log({ conferidos: ids.size, novos: count, aplicar: apply })
  }, { isolationLevel: 'Serializable', timeout: 45000 })
}
reconcile().catch(error => { console.error('Conciliação cancelada.', error.name, error.code || ''); process.exitCode = 1 })
  .finally(() => db.$disconnect())
