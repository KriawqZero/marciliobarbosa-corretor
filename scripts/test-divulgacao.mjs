// Após migrações, scripts/memory/fixtures.mjs e build. Rodar separado do teste de atendimento.
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { createHash, randomBytes, randomUUID } from 'node:crypto'
import { access } from 'node:fs/promises'
import { createServer } from 'node:net'
import { setTimeout as delay } from 'node:timers/promises'
import pg from 'pg'
import sharp from 'sharp'

const dbUrl = URL.parse(process.env.DATABASE_URL ?? '')
if (!dbUrl || !['postgres:', 'postgresql:'].includes(dbUrl.protocol) ||
    dbUrl.hostname !== '127.0.0.1' || dbUrl.port !== '55439' || dbUrl.hash ||
    !['', '?schema=public'].includes(dbUrl.search) ||
    dbUrl.username !== 'memory_bench' || !dbUrl.password || dbUrl.pathname !== '/memory_bench') {
  throw new Error('Use exclusivamente o banco descartável memory_bench em 127.0.0.1:55439.')
}
// Mesmo formato restrito que o servidor aceita para ler as imagens sintéticas.
dbUrl.protocol = 'postgresql:'
dbUrl.search = ''

const base = 'http://127.0.0.1:4322'
const endpoint = '/api/gestao/divulgacao'
const apiPassword = randomBytes(32).toString('base64url')
const accounts = ['corretor', 'operacao'].map(role => ({
  role, id: randomUUID(), token: randomBytes(32).toString('base64url'),
  email: `${role}-${randomUUID()}@example.invalid`, password: `Teste!${randomUUID()}Aa1`,
}))
const image = '/memory-fixtures/0.jpg'
const property = {
  slug: `teste-divulgacao-${randomUUID()}`, title: 'Casa sintética no Centro',
  purpose: 'venda', type: 'casa', city: 'corumba', neighborhood: 'Centro',
  price: 275000, totalArea: 200, bedrooms: 2, bathrooms: 1, parkingSpaces: 1,
  shortDescription: 'Casa para o teste local da carteira de divulgação.',
  longDescription: 'Ficha sintética para conferir a revisão de preço e a retirada de materiais.',
  coverImageUrl: image, images: [{ src: image, width: 3200, height: 2400, alt: 'Imagem sintética' }],
}
const approval = {
  action: 'aprovar', authorized: true, checked: true, channels: ['grupo', 'creci'],
  days: 30, financing: 'desconhecido', cep: '', usefulArea: null,
}
const simulate = { action: 'simular', channel: 'grupo' }
const db = new pg.Client({ connectionString: dbUrl.href })
let child, id, broker, operator, seeded = false

async function request(path, { method = 'GET', cookie, data, legacy, status = 200 } = {}) {
  const headers = { 'Content-Type': 'application/json' }
  if (cookie) headers.Cookie = cookie
  if (legacy) headers.Authorization = `Bearer ${apiPassword}`
  if (method !== 'GET') headers.Origin = base
  const response = await fetch(base + path, {
    method, headers, body: JSON.stringify(data), redirect: 'error', signal: AbortSignal.timeout(15000),
  })
  assert.ok([status].flat().includes(response.status),
    `${method} ${path} ${data?.action ?? ''} retornou HTTP ${response.status} em vez de ${status}`)
  return response
}

async function activate({ role, id, email, password, token }) {
  const hash = createHash('sha256').update(token).digest('hex')
  await db.query(`INSERT INTO "LeadAccess" (id, role, "inviteHash", "inviteUntil")
    VALUES ($1, $2, $3, now() + interval '15 minutes')`, [id, role, hash])
  seeded = true
  const res = await request('/api/gestao/sessao', {
    method: 'POST', data: { action: 'ativar', email, password, token },
  })
  const cookie = res.headers.getSetCookie().find(value => /;\s*httponly/i.test(value))
  assert.ok(cookie)
  return cookie.split(';')[0]
}

const read = async () => (await request(endpoint, { cookie: broker })).json()
const group = item => item.tasks.find(task => task.channel === 'grupo')?.action
const update = fields => request('/api/imovel', { method: 'PUT', data: { id, ...fields }, legacy: true })
const submit = (item, action, cookie = broker, status = 200) => request(endpoint, {
  method: 'POST', cookie, status, data: { id, version: item.version, revision: item.revision, ...action },
})

async function current(state) {
  const item = (await read()).items.find(entry => entry.id === id)
  assert.ok(item, 'Imóvel sintético ausente da carteira')
  assert.equal(item.state, state, `Esperado ${state}, recebido ${item.state}. ${item.blockers.join(' ')}`)
  return item
}

async function approve(days) {
  await submit(await current('revisar'), { ...approval, days })
  const item = await current('aprovado')
  assert.deepEqual([...item.selected].sort(), ['creci', 'grupo'])
  assert.equal(group(item), 'incluir')
  const duration = Date.parse(item.expiresAt) - Date.parse(item.approvedAt)
  assert.ok(Math.abs(duration - days * 86_400_000) < 1000, 'Validade diferente da solicitada')
  assert.equal(item.reminder, days <= 7)
  return item
}

await access('public' + image)
await db.connect()
try {
  assert.equal((await db.query('SELECT 1 FROM "LeadAccess" LIMIT 1')).rowCount, 0, 'Já há contas de gestão')
  await new Promise((done, reject) => {
    const server = createServer()
    server.once('error', reject)
    server.listen(4322, '127.0.0.1', () => server.close(done))
  })
  child = spawn(process.execPath, ['node_modules/next/dist/bin/next', 'start', '--hostname', '127.0.0.1', '--port', '4322'], {
    env: {
      PATH: process.env.PATH, NODE_ENV: 'production', NEXT_TELEMETRY_DISABLED: '1',
      DATABASE_URL: dbUrl.href, API_PASSWORD: apiPassword, NEXT_PUBLIC_SITE_URL: base,
      LEAD_EMAIL_ENABLED: '0', INDEXNOW_KEY: '', RESEND_API_KEY: '', AWS_ACCESS_KEY_ID: '',
      AWS_SECRET_ACCESS_KEY: '', AWS_ENDPOINT_URL: '', AWS_S3_BUCKET_NAME: '',
    },
    stdio: 'ignore',
  })
  for (let i = 0; ; i++) {
    if (child.exitCode !== null || child.signalCode !== null || i === 100) throw new Error('Build Next indisponível')
    try { if ((await fetch(base + '/robots.txt', { redirect: 'error', signal: AbortSignal.timeout(2000) })).ok) break } catch {}
    await delay(200)
  }

  await request(endpoint, { status: 401 })
  broker = await activate(accounts[0])
  operator = await activate(accounts[1])
  const created = await request('/api/imovel', { method: 'POST', legacy: true, data: property, status: 201 })
  id = (await created.json()).property.id
  assert.ok(id)
  const detail = `/api/imovel?id=${encodeURIComponent(id)}`
  await request(detail, { status: 404 })
  let first = await current('revisar')
  assert.equal(first.siteVisible, false)
  const photo = new URL(first.photos[0], base)
  assert.equal(photo.origin, base)
  assert.equal(photo.pathname, endpoint + '/foto')
  assert.equal(photo.searchParams.get('id'), id)
  assert.equal(photo.searchParams.get('version'), first.version)
  assert.equal(photo.searchParams.get('index'), '0')
  const path = photo.pathname + photo.search
  await request(path, { status: 401 })
  const jpeg = await request(path, { cookie: broker })
  assert.match(jpeg.headers.get('content-type'), /^image\/jpeg/)
  assert.match(jpeg.headers.get('cache-control'), /no-store/)
  const meta = await sharp(Buffer.from(await jpeg.arrayBuffer())).metadata()
  assert.ok(meta.format === 'jpeg' && Math.max(meta.width, meta.height) <= 1920 && !meta.exif)
  console.log('PASS ficha nova privada e JPEG protegido e dimensionado')

  await request(endpoint + '/xml?portal=creci', { status: 401 })
  await submit(first, { action: 'fotos', indexes: [0] }, operator, 403)
  for (const indexes of [[], [1], [0,0], [-1], ['0']]) await submit(first, { action: 'fotos', indexes }, broker, 400)
  const ref = { action: 'referencia', channel: 'grupo', externalUrl: 'https://www.facebook.com/groups/1/posts/2/?fbclid=remove' }
  await submit(first, { ...ref, externalUrl: 'https://facebook.com.example.invalid/path' }, broker, 400)
  await submit(first, ref, operator)
  first = await current('revisar')
  assert.equal(first.tasks.find(t => t.channel === 'grupo').externalUrl, 'https://www.facebook.com/groups/1/posts/2/')
  assert.equal(group(first), 'retirar')
  await submit(first, { ...ref, externalUrl: '' }, operator)
  first = await current('revisar')
  await submit(first, approval, operator, 403)
  for (const invalid of [{ days: 0 }, { days: 31 }, { checked: false }, { authorized: false }]) {
    await submit(first, { ...approval, ...invalid }, broker, [400, 422])
  }
  const approved = await approve(30)
  await submit(approved, { ...simulate, expected: 'retirar' }, operator, 409)
  await submit(first, approval, broker, 409)
  assert.match(approved.portalIssues.creci.join(' '), /CEP/i)
  assert.match(approved.portalIssues.creci.join(' '), /foto/i)
  const feed = (await read()).feeds.creci
  assert.equal(feed.codes.includes(approved.code), false)
  assert.ok(feed.blocked.some(label => label.startsWith(approved.code)))
  await submit(approved, simulate, operator)
  await request(detail, { status: 404 })
  assert.equal(group(await current('aprovado')), 'manter')
  console.log('PASS aprovação exclusiva, validade, revisão concorrente, grupo simulado e CRECI bloqueado')

  await update({ featured: true })
  const featured = await current('aprovado')
  assert.equal(group(featured), 'manter')
  await update({ price: property.price + 10000 })
  const changed = await current('revisar')
  assert.notEqual(changed.version, featured.version)
  assert.equal(group(changed), 'retirar')
  await submit(changed, simulate, operator)
  await update({ price: property.price })
  const restored = await current('revisar')
  assert.equal(restored.price, property.price)
  assert.ok(!['incluir', 'atualizar', 'retirar'].includes(group(restored)))
  console.log('PASS destaque mantém aprovação e preço restaurado exige nova revisão após retirada')

  await submit(await approve(1), simulate, operator)
  await db.query(`UPDATE "Promotion" SET "approvedAt" = now() - interval '2 days',
    "expiresAt" = now() - interval '1 day' WHERE "propertyId" = $1`, [id])
  const expired = await current('expirado')
  assert.equal(group(expired), 'retirar')
  await submit(expired, simulate, operator)
  await submit(await current('expirado'), approval)
  const renewed = await current('aprovado')
  await submit(renewed, { action: 'pausar' }, operator, 403)
  await submit(renewed, { action: 'pausar' })
  const paused = await current('pausado')
  await submit(paused, { action: 'restaurar' }, operator, 403)
  await submit(paused, { action: 'restaurar' })
  console.log('PASS validade vencida gera retirada e pausa exige nova aprovação do corretor')

  await submit(await approve(30), simulate, operator)
  await update({ status: 'reservado' })
  assert.equal(group(await current('indisponivel')), 'retirar')
  await request(detail, { method: 'DELETE', legacy: true })
  const deleted = await read()
  assert.ok(!deleted.items.some(row => row.id === id))
  const pending = row => row.id === id && row.channel === 'grupo'
  assert.ok(deleted.removals.some(pending))
  await request(endpoint, { method: 'POST', cookie: operator, data: { action: 'baixa', id, channel: 'grupo' } })
  assert.ok(!(await read()).removals.some(pending))
  console.log('PASS reserva exige retirada e exclusão preserva a pendência até a baixa')
} finally {
  if (child && child.exitCode === null && child.signalCode === null) {
    child.kill('SIGTERM')
    await new Promise(done => {
      child.once('exit', done)
      setTimeout(() => child.kill('SIGKILL'), 5000).unref()
    })
  }
  try {
    if (seeded) {
      // O slug aleatório permite limpar também uma criação cuja resposta falhou.
      id ??= (await db.query('SELECT id FROM "Property" WHERE slug = $1', [property.slug])).rows[0]?.id
      if (id) {
        await db.query('DELETE FROM "PromotionEvent" WHERE "propertyId" = $1', [id])
        await db.query('DELETE FROM "PromotionTarget" WHERE "propertyId" = $1', [id])
        await db.query('DELETE FROM "Promotion" WHERE "propertyId" = $1', [id])
        await db.query('DELETE FROM "Property" WHERE id = $1 AND slug = $2', [id, property.slug])
      }
      await db.query('DELETE FROM "LeadAccess" WHERE id = ANY($1::text[])', [accounts.map(a => a.id)])
      await db.query('DELETE FROM "User" WHERE email = ANY($1::text[])', [accounts.map(a => a.email)])
    }
  } finally {
    await db.end()
  }
}
