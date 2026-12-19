// Uso pontual. Execute sem parâmetros e confira plano.json antes de --apply.
// O script nunca altera o banco. A troca e a reversão das URLs usam verificado.json.
import 'dotenv/config'
import assert from 'node:assert/strict'
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import pg from 'pg'
import { generateFinalPath, photoCopyStorage } from '../src/lib/storage'

const base = 'backups/20261219-canais'
const output = base + '/fotos'
const host = 'https://media.marciliobarbosacorretor.com.br'
const bucket = 'marciliobarbosa-corretor'
const root = host + '/' + bucket + '/'
const counts = new Map([['MB13', 40], ['MB24', 37], ['MB34', 4]])
const apply = process.argv[2] === '--apply'

type Source = { ref: string, id: string, src: string, cover: boolean, bytes: number, type: string, eTag: string }
type Gallery = { ref: string, propertyId: string, imageId: string, src: string, cover: boolean }
type Row = Gallery & Pick<Source, 'bytes' | 'type' | 'eTag'> & { dest: string }

async function gallery() {
  assert(process.env.DATABASE_URL)
  const db = new pg.Client({ connectionString: process.env.DATABASE_URL, connectionTimeoutMillis: 8000 })
  await db.connect()
  try {
    await db.query('BEGIN READ ONLY')
    const result = await db.query<Gallery>(`
      SELECT x.code AS ref, i."propertyId", i.id AS "imageId", i.src, i.src = p."coverImageUrl" AS cover
      FROM "Promotion" x JOIN "Property" p ON p.id = x."propertyId"
      JOIN "PropertyImage" i ON p.id = i."propertyId"
      WHERE x.code = ANY($1::text[]) AND i.src LIKE '%/temp/%'
      ORDER BY x.code, i."sortOrder", i.id`, [Array.from(counts.keys())])
    await db.query('ROLLBACK')
    return result.rows
  } finally { await db.end() }
}

function plan(list: Gallery[], audit: Source[]): Row[] {
  const byUrl = new Map(audit.map(row => [row.src, row]))
  assert(list.length === audit.length && byUrl.size === list.length)
  assert(new Set(list.map(i => i.src)).size === list.length)
  for (const [ref, count] of counts) {
    const group = list.filter(i => i.ref === ref)
    assert(group.length === count && new Set(group.map(i => i.propertyId)).size === 1)
    assert(group.filter(i => i.cover).length === (ref === 'MB24' ? 0 : 1))
  }
  return list.map(item => {
    const row = byUrl.get(item.src)
    assert(row && row.id === item.propertyId && row.cover === item.cover && row.ref === item.ref)
    assert(/^[a-z0-9]+$/.test(row.id) && /^"[0-9a-f]{32}"$/.test(row.eTag))
    assert(Number.isSafeInteger(row.bytes) && row.bytes > 0 && row.bytes <= 10485760)
    assert(item.src.startsWith(root) &&
      /^properties\/temp\/[0-9a-f-]{36}\/[\w.-]+\.(png|jpg)$/.test(item.src.slice(root.length)))
    const extension = item.src.endsWith('.jpg') ? 'jpg' : 'png'
    assert(row.type === (extension === 'jpg' ? 'image/jpeg' : 'image/png'))
    // Cada arquivo distinto recebe uma chave nesta pasta. Preservar cada linha e a ordem no banco.
    const dest = root + generateFinalPath('consolidada-' + row.eTag.slice(1, -1) + '.' + extension, row.id)
    return { ...item, dest, eTag: row.eTag, bytes: row.bytes, type: row.type }
  })
}

async function batch(rows: Row[], worker: (row: Row) => Promise<void>) {
  for (let i = 0; i < rows.length; i += 5) {
    const group = await Promise.allSettled(rows.slice(i, i + 5).map(worker))
    const failed = group.find(result => result.status === 'rejected')
    if (failed) throw failed.reason
  }
}

async function save(rows: Row[], verified: boolean) {
  const path = output + (verified ? '/verificado.json' : '/plano.json')
  await mkdir(output, { recursive: true, mode: 0o700 })
  const tmp = path + '.' + process.pid
  await writeFile(tmp, JSON.stringify({ verified, rows }, null, 2) + '\n', { mode: 0o600, flag: 'wx' })
  await rename(tmp, path)
}

// O CDN pode converter HEAD em GET na origem quando ainda não tem o objeto em cache.
// Conferir o MinIO pela listagem autenticada e a entrega pública pela URL sem assinatura.
async function verifyPublic(url: string, row: Row) {
  const res = await fetch(url, { method: 'HEAD', redirect: 'error', signal: AbortSignal.timeout(15000) })
  assert(res.status === 200 && res.headers.get('etag') === row.eTag &&
    Number(res.headers.get('content-length')) === row.bytes && res.headers.get('content-type') === row.type)
}

async function verifiedObjects(storage: ReturnType<typeof photoCopyStorage>, files: Row[]) {
  const existing = new Set<string>()
  for (const id of new Set(files.map(row => row.propertyId))) {
    const prefix = generateFinalPath('consolidada-', id)
    for (const obj of await storage.listedObjects(prefix)) {
      assert(obj.Key?.startsWith(prefix))
      const row = files.find(file => file.dest === root + obj.Key)
      if (!row) continue
      assert(row.eTag === obj.ETag && row.bytes === obj.Size)
      existing.add(row.dest)
    }
  }
  await batch(files.filter(row => existing.has(row.dest)), row => verifyPublic(row.dest, row))
  return existing
}

async function run() {
  assert(process.argv.length === (apply ? 3 : 2))
  for (const url of [process.env.AWS_ENDPOINT_URL, process.env.AWS_PUBLIC_URL])
    assert(url && new URL(url).href === host + '/')
  assert(process.env.AWS_S3_BUCKET_NAME === bucket)
  const audit = JSON.parse(await readFile(base + '/auditoria/fotos-temporarias.json', 'utf8'))
  const rows = plan(await gallery(), audit)
  if (apply) assert.deepEqual(JSON.parse(await readFile(output + '/plano.json', 'utf8')), { verified: false, rows })
  const files = [...new Map(rows.map(row => [row.dest, row])).values()]
  const storage = photoCopyStorage()
  try {
    await batch(rows, row => verifyPublic(row.src, row))
    const existing = await verifiedObjects(storage, files)
    const missing = files.filter(row => !existing.has(row.dest))
    console.log({ linhas: rows.length, capas: rows.filter(i => i.cover).length, arquivos: files.length,
      copiar: missing.length, bytes: missing.reduce((n, row) => n + row.bytes, 0), aplicar: apply })
    if (apply) {
      await batch(missing, row => storage.copyMissing(row.src.slice(root.length), row.dest.slice(root.length), row.eTag))
      if (missing.length) assert((await verifiedObjects(storage, files)).size === files.length)
      assert.deepEqual(plan(await gallery(), audit), rows)
    }
    await save(rows, apply)
    console.log(apply ? 'Cópias conferidas. Banco inalterado.' : 'Ensaio concluído. Somente leituras externas.')
  } finally { storage.close() }
}

run().catch(error => {
  // Um erro de SDK pode carregar cabeçalhos ou dados internos. Não imprimi-los.
  console.error('Consolidação interrompida.', error.name, error.code || error.$metadata?.httpStatusCode || '')
  process.exitCode = 1
})
