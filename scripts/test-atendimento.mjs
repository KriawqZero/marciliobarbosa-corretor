// Rodar após o build, as migrações e scripts/memory/fixtures.mjs no banco descartável.
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { createHash, randomBytes, randomUUID } from 'node:crypto'
import { createServer } from 'node:net'
import { setTimeout as delay } from 'node:timers/promises'
import pg from 'pg'

const dbUrl = URL.parse(process.env.DATABASE_URL ?? '')
if (!dbUrl || !['postgres:', 'postgresql:'].includes(dbUrl.protocol) ||
    dbUrl.hostname !== '127.0.0.1' || dbUrl.port !== '55439' || dbUrl.hash ||
    !['', '?schema=public'].includes(dbUrl.search) ||
    dbUrl.username !== 'memory_bench' || dbUrl.pathname !== '/memory_bench') {
  throw new Error('Use exclusivamente o banco descartável memory_bench em 127.0.0.1:55439.')
}

const base = 'http://127.0.0.1:4321'
const session = '/api/gestao/sessao', queue = '/api/gestao/fila', leads = '/api/leads'
const run = randomUUID()
const message = `Pedido sintético ${run}`
const note = `Nota privada ${run}`
const lead = {
  name: 'Cliente Sintético', phone: '67999991234', preference: 'telefone',
  intent: 'visita', propertyId: 'memory-fixture-0', period: 'manha',
  source: 'grupo', message, requestId: randomUUID(),
}
const invalid = { ...lead, phone: '12', requestId: randomUUID() }
const paused = { ...lead, requestId: randomUUID() }
const privateTest = { ...lead, requestId: randomUUID() }
const requestIds = [lead.requestId, invalid.requestId, paused.requestId, privateTest.requestId]
const accounts = ['corretor', 'operacao'].map(role => ({
  role, id: randomUUID(), token: randomBytes(32).toString('base64url'),
  email: `${role}-${randomUUID()}@example.invalid`, password: `Teste!${randomUUID()}Aa1`,
}))
const db = new pg.Client({ connectionString: dbUrl.href })
const apiPassword = 'synthetic-local-only'
let child, seeded = false

async function request(path, { method = 'GET', data, cookie, origin = base, bearer, status = 200 } = {}) {
  const headers = { 'Content-Type': 'application/json' }
  if (cookie) headers.Cookie = cookie
  if (origin && method !== 'GET') headers.Origin = origin
  if (bearer) headers.Authorization = `Bearer ${bearer}`
  const res = await fetch(base + path, {
    method, headers, body: JSON.stringify(data), redirect: 'error', signal: AbortSignal.timeout(15000),
  })
  assert.ok([status].flat().includes(res.status), `${method} ${path} retornou HTTP ${res.status}`)
  return res
}

async function login({ token, email, password }, activate) {
  const data = activate ? { action: 'ativar', token, email, password } : { action: 'entrar', email, password }
  const res = await request(session, { method: 'POST', data })
  const cookie = res.headers.getSetCookie().find(value => /;\s*httponly/i.test(value))
  assert.ok(cookie && /;\s*samesite=(strict|lax)/i.test(cookie), 'Cookie de sessão sem proteção')
  return cookie.split(';')[0]
}

const read = async cookie => (await request(queue, { cookie })).json()
const enabled = async () => (await (await request(leads + '/status')).json()).enabled
const submit = (data, status) => request(leads, { method: 'POST', data, status })
const count = async () => (await db.query('SELECT id FROM "Lead" WHERE "requestId" = ANY($1::text[])', [requestIds])).rowCount

await db.connect()
try {
  assert.equal((await db.query('SELECT 1 FROM "LeadAccess" LIMIT 1')).rowCount, 0, 'Já há contas de gestão')
  assert.equal((await db.query('SELECT 1 FROM "Property" WHERE id = $1 AND status = $2',
    [lead.propertyId, 'disponivel'])).rowCount, 1, 'Prepare primeiro os imóveis sintéticos')
  await new Promise((done, reject) => {
    const server = createServer()
    server.once('error', reject)
    server.listen(4321, '127.0.0.1', () => server.close(done))
  })
  child = spawn(process.execPath, ['node_modules/next/dist/bin/next', 'start', '--hostname', '127.0.0.1', '--port', '4321'], {
    env: {
      PATH: process.env.PATH, NODE_ENV: 'production', NEXT_TELEMETRY_DISABLED: '1',
      DATABASE_URL: dbUrl.href, API_PASSWORD: apiPassword, BCRYPT_SALT_ROUNDS: '4',
      NEXT_PUBLIC_SITE_URL: base, LEAD_EMAIL_ENABLED: '0', INDEXNOW_KEY: '', RESEND_API_KEY: '',
    },
    stdio: 'ignore',
  })
  for (let i = 0; ; i++) {
    if (child.exitCode !== null || child.signalCode !== null || i === 100) throw new Error('Build Next indisponível')
    try { if ((await fetch(base + '/robots.txt', { redirect: 'error' })).ok) break } catch {}
    await delay(200)
  }

  assert.equal(await enabled(), false)
  await request(queue, { status: 401 })
  await request(leads, { status: 401 })
  for (const { id, role, token } of accounts) {
    const hash = createHash('sha256').update(token).digest('hex')
    await db.query(`INSERT INTO "LeadAccess" (id, role, "inviteHash", "inviteUntil")
      VALUES ($1, $2, $3, now() + interval '15 minutes')`, [id, role, hash])
    seeded = true
  }
  const broker = await login(accounts[0], true)
  const operator = await login(accounts[1], true)
  const { token, email, password } = accounts[0]
  await request(session, { method: 'POST', data: { action: 'ativar', token, email, password }, status: 403 })
  const open = { method: 'PUT', cookie: broker, data: { enabled: true } }
  await request(queue, { ...open, origin: null, status: 403 })
  await request(queue, { ...open, origin: 'https://example.invalid', status: 403 })
  await request(queue, { ...open, cookie: operator, status: 403 })
  assert.equal(await enabled(), false)
  await request(queue, open)
  assert.equal(await enabled(), true)
  console.log('PASS acesso individual, origem obrigatória e ativação pelo corretor')

  await submit(invalid, [400, 422])
  assert.equal(await count(), 0)
  const first = await (await submit(lead, 201)).json()
  assert.ok(first.protocol)
  assert.equal((await (await submit(lead, 200)).json()).protocol, first.protocol)
  assert.equal(await count(), 1)
  console.log('PASS validação e protocolo único na repetição do pedido')

  const inbox = await read(broker)
  assert.equal(inbox.role, 'corretor')
  const item = inbox.items.find(row => row.message.includes(run))
  assert.ok(item && item.firstReplyAt === null)
  const path = `${leads}/${item.id}`
  const take = { method: 'PATCH', cookie: broker, data: { version: item.version, stage: 'assumido', note } }
  await request(path, { ...take, cookie: operator, status: 403 })
  await request(path, take)
  await request(path, { ...take, status: 409 })
  const current = async () => (await read(broker)).items.find(row => row.id === item.id)
  const assigned = await current()
  assert.ok(assigned.stage === 'assumido' && assigned.firstReplyAt === null)
  await request(path, { ...take, data: { ...take.data, version: assigned.version, stage: 'respondido' } })
  const replied = await current()
  assert.ok(replied.stage === 'respondido' && replied.firstReplyAt && replied.history.length >= 2)
  console.log('PASS primeira resposta humana, histórico e proteção contra edição desatualizada')

  const due = new Date(Date.now() + 3600000).toISOString()
  await request(path, { ...take, data: { version: replied.version, stage: 'respondido', nextAt: due } })
  const reminder = await current()
  assert.equal(reminder.nextAt, due)
  await request(path, { ...take, data: { version: reminder.version, stage: 'respondido', nextAt: null } })
  assert.equal((await current()).nextAt, null)
  await db.query(`UPDATE "Property" SET status = 'reservado' WHERE id = $1`, [lead.propertyId])
  try {
    await request(path, { ...take, data: { version: (await current()).version, stage: 'visita_confirmada' }, status: 409 })
    await submit(paused, 409)
  } finally {
    await db.query(`UPDATE "Property" SET status = 'disponivel' WHERE id = $1`, [lead.propertyId])
  }
  console.log('PASS baixa de lembrete e proteção de visita a imóvel reservado')
  const summary = await read(operator)
  assert.ok(summary.role === 'operacao' && summary.counts && summary.bySource && summary.items.length === 0)
  for (const value of [run, lead.name, lead.phone, item.id]) assert.ok(!JSON.stringify(summary).includes(value))
  const legacy = await (await request(leads, { bearer: apiPassword })).json()
  const row = legacy.leads.find(entry => entry.id === item.id)
  assert.ok(row && row.property?.id === lead.propertyId)
  assert.deepEqual(Object.keys(row).sort(), [
    'channel', 'createdAt', 'email', 'id', 'message', 'name', 'phone', 'property', 'propertyId',
  ])
  assert.ok(!JSON.stringify(legacy).includes(note))
  console.log('PASS privacidade da operação e compatibilidade com o aplicativo antigo')

  await request(queue, { ...open, data: { enabled: false } })
  assert.equal(await enabled(), false)
  await submit(paused, [403, 409, 423, 503])
  assert.equal(await count(), 1)
  const simulate = { method: 'POST', data: privateTest }
  await request(leads + '?teste=1', { ...simulate, status: 401 })
  await request(leads + '?teste=1', { ...simulate, cookie: operator, status: 403 })
  const simulation = await (await request(leads + '?teste=1', { ...simulate, cookie: broker, status: 201 })).json()
  assert.match(simulation.protocol, /^TESTE-/)
  assert.equal((await read(broker)).counts.total, inbox.counts.total)
  assert.equal((await read(broker)).counts.testes, 1)
  assert.equal((await (await request(leads, { bearer: apiPassword })).json()).total, legacy.total)
  console.log('PASS teste privado isolado das métricas comerciais e do app')
  await request(session, { method: 'POST', cookie: broker, data: { action: 'sair' }, status: [200, 204] })
  await request(queue, { cookie: broker, status: 401 })
  const renewed = await login(accounts[0], false)
  assert.ok((await read(renewed)).items.some(entry => entry.id === item.id))
  console.log('PASS pausa sem perda, revogação da sessão e novo login')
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
      await db.query('DELETE FROM "Lead" WHERE "requestId" = ANY($1::text[])', [requestIds])
      await db.query('DELETE FROM "LeadAccess" WHERE id = ANY($1::text[])', [accounts.map(a => a.id)])
      await db.query('DELETE FROM "User" WHERE email = ANY($1::text[])', [accounts.map(a => a.email)])
    }
  } finally {
    await db.end()
  }
}
