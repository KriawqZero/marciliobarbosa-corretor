import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { mkdir, open, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { createServer } from 'node:net'
import { setTimeout as delay } from 'node:timers/promises'
import pg from 'pg'
import sharp from 'sharp'

const url = new URL(process.env.DATABASE_URL)
if (url.hostname !== '127.0.0.1' || url.port !== '55439' ||
    url.pathname !== '/memory_bench' || url.username !== 'memory_bench') {
  throw new Error('Refusing a non-benchmark database')
}
const port = 4319, base = `http://127.0.0.1:${port}`
await new Promise((done, reject) => {
  const server = createServer()
  server.once('error', reject)
  server.listen(port, '127.0.0.1', () => server.close(done))
})
await mkdir('benchmarks/memory/smoke', { recursive: true })
const log = await open('benchmarks/memory/smoke/server.log', 'w')
const db = new pg.Client({ connectionString: url.href })
await db.connect()
const child = spawn(process.execPath,
  ['node_modules/next/dist/bin/next', 'start', '--hostname', '127.0.0.1', '--port', String(port)],
  { env: { PATH: process.env.PATH, NODE_ENV: 'production', NEXT_TELEMETRY_DISABLED: '1',
    DATABASE_URL: url.href, API_PASSWORD: 'synthetic-local-only', BCRYPT_SALT_ROUNDS: '4',
    NEXT_PUBLIC_SITE_URL: base }, stdio: ['ignore', log.fd, log.fd] })
const checks = []
const token = { Authorization: 'Bearer synthetic-local-only' }
const jsonHeaders = { ...token, 'Content-Type': 'application/json' }
const email = `memory-smoke-${Date.now()}@example.invalid`
let propertyId, failure
async function check(name, task) {
  await task()
  checks.push(name)
  console.log(`PASS ${name}`)
}
async function get(path, options = {}, expected = 200) {
  const response = await fetch(base + path, { ...options, signal: AbortSignal.timeout(30000) })
  assert.equal(response.status, expected, path)
  return response
}
async function eventuallyText(path, text, present = true) {
  for (let i = 0; i < 30; i++) {
    const response = await fetch(base + path)
    const html = await response.text()
    if (html.includes(text) === present) return
    await delay(100)
  }
  assert.fail(`${path}: ${present ? 'missing' : 'still contains'} ${text}`)
}
try {
  for (let i = 0; ; i++) {
    if (child.exitCode !== null || child.signalCode !== null || i === 150) throw new Error('Next failed to start')
    try { if ((await fetch(base + '/robots.txt')).ok) break } catch {}
    await delay(200)
  }
  await check('SSR home, category, listing, detail, sitemap and feed', async () => {
    for (const path of ['/', '/imoveis', '/imoveis/casas', '/imovel/memory-fixture-0', '/sitemap.xml', '/feed.xml']) {
      const html = await (await get(path)).text()
      assert.match(html, /Casa sintética|memory-fixture/)
    }
  })
  await check('search filters return the matching synthetic listing', async () => {
    const html = await (await get('/imoveis?busca=Casa%20sint%C3%A9tica%2023')).text()
    assert.ok(html.includes('Casa sintética 23'))
    assert.ok(!html.includes('Casa sintética 22'))
  })
  await check('invalid category returns 404', async () => { await get('/imoveis/invalid-local-category', {}, 404) })
  await check('stats and leads authorization and reads', async () => {
    for (const path of ['/api/stats', '/api/leads']) await get(path, {}, 401)
    const stats = await (await get('/api/stats', { headers: token })).json()
    assert.ok(stats.properties.total >= 24)
    const leads = await (await get('/api/leads', { headers: token })).json()
    assert.ok(Array.isArray(leads.leads))
  })
  await check('user creation, duplicate, validation and secret omission', async () => {
    const body = JSON.stringify({ email, password: 'synthetic-local-password' })
    await get('/api/user', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body }, 401)
    const payload = await (await get('/api/user', { method: 'POST', headers: jsonHeaders, body }, 201)).json()
    assert.equal(payload.user.email, email)
    assert.equal(payload.user.role, 'user')
    assert.ok(!('passwordHash' in payload.user))
    await get('/api/user', { method: 'POST', headers: jsonHeaders, body }, 409)
    await get('/api/user', { method: 'POST', headers: jsonHeaders, body: '{}' }, 400)
  })
  await check('WebP resizing at all configured qualities and large gallery width', async () => {
    for (const [width, quality] of [[640, 70], [1080, 75], [2560, 85]]) {
      const response = await get(`/_next/image?url=%2Fmemory-fixtures%2F0.jpg&w=${width}&q=${quality}`,
        { headers: { Accept: 'image/avif,image/webp' } })
      assert.equal(response.headers.get('content-type'), 'image/webp')
      const image = await sharp(Buffer.from(await response.arrayBuffer())).metadata()
      assert.equal(image.width, width)
      assert.equal(image.format, 'webp')
    }
  })
  await check('image fallback and unsupported width/quality', async () => {
    const response = await get('/_next/image?url=%2Fmemory-fixtures%2F0.jpg&w=640&q=75',
      { headers: { Accept: 'image/jpeg' } })
    assert.equal(response.headers.get('content-type'), 'image/jpeg')
    assert.equal((await sharp(Buffer.from(await response.arrayBuffer())).metadata()).width, 640)
    await get('/_next/image?url=%2Fmemory-fixtures%2F0.jpg&w=3840&q=75', {}, 400)
    await get('/_next/image?url=%2Fmemory-fixtures%2F0.jpg&w=640&q=90', {}, 400)
  })
  await check('new properties are private drafts', async () => {
    const body = JSON.stringify({ title: 'Casa memory smoke recém criada', purpose: 'venda',
      type: 'casa', city: 'corumba', price: 311111, coverImageUrl: '/memory-fixtures/0.jpg' })
    await get('/api/imovel', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body }, 401)
    const payload = await (await get('/api/imovel', { method: 'POST', headers: jsonHeaders, body }, 201)).json()
    propertyId = payload.property.id
    assert.ok(propertyId)
    await get(`/api/imovel?id=${propertyId}`, {}, 404)
    await get(`/api/imovel?slug=${payload.property.slug}`, {}, 404)
    await get(`/api/imovel?id=${propertyId}`, { headers: token })
    assert.ok(!(await (await get('/')).text()).includes(payload.property.title))
    for (const path of ['/sitemap.xml', '/feed.xml', '/imoveis', '/api/imovel?limit=100']) {
      assert.ok(!(await (await get(path)).text()).includes(payload.property.slug), path)
    }
    await get('/imovel/' + payload.property.slug, {}, 404)
    // Exercitar também o fluxo antigo de edição de um imóvel já público.
    await db.query('UPDATE "Property" SET "siteVisible" = true WHERE id = $1', [propertyId])
  })
  await check('property update and immediate API consistency', async () => {
    const body = JSON.stringify({ id: propertyId, title: 'Casa memory smoke editada', price: 399999 })
    await get('/api/imovel', { method: 'PUT', headers: jsonHeaders, body })
    const payload = await (await get(`/api/imovel?id=${propertyId}`)).json()
    assert.equal(payload.property.title, 'Casa memory smoke editada')
    assert.equal(payload.property.price, 399999)
    await eventuallyText('/', 'Casa memory smoke editada')
  })
  await check('property deletion and catalog invalidation', async () => {
    await get(`/api/imovel?id=${propertyId}`, { method: 'DELETE', headers: token })
    await get(`/api/imovel?id=${propertyId}`, {}, 404)
    await eventuallyText('/', 'Casa memory smoke editada', false)
  })
} catch (error) {
  failure = String(error)
} finally {
  // Only test-owned rows are removed; all writes stayed in the disposable DB.
  if (propertyId) await db.query('DELETE FROM "Property" WHERE id = $1', [propertyId])
  await db.query('DELETE FROM "User" WHERE email = $1', [email])
  await db.end()
  child.kill('SIGTERM')
  await new Promise(done => {
    if (child.exitCode !== null || child.signalCode !== null) return done()
    child.once('exit', done)
    setTimeout(() => child.kill('SIGKILL'), 5000).unref()
  })
  await log.close()
}
await writeFile(resolve('benchmarks/memory/smoke/summary.json'),
  JSON.stringify({ checks, failure, passed: !failure }, null, 2) + '\n')
if (failure) throw new Error(failure)
