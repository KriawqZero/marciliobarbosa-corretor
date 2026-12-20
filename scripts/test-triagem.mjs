// Executar após o build e test-atendimento.mjs. Não requer imóveis cadastrados.
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { createHash, randomBytes, randomUUID } from 'node:crypto'
import { createServer } from 'node:net'
import { setTimeout as delay } from 'node:timers/promises'
import pg from 'pg'

const dbUrl = URL.parse(process.env.DATABASE_URL ?? '')
if (!dbUrl || !['postgres:', 'postgresql:'].includes(dbUrl.protocol) ||
    dbUrl.hostname !== '127.0.0.1' || dbUrl.port !== '55439' || dbUrl.hash ||
    !['', '?schema=public'].includes(dbUrl.search) || !dbUrl.password ||
    dbUrl.username !== 'memory_bench' || dbUrl.pathname !== '/memory_bench') {
  throw new Error('Use exclusivamente o banco descartável memory_bench em 127.0.0.1:55439.')
}
dbUrl.search = ''
const db = new pg.Client({ connectionString: dbUrl.href })
const port = 4323
const base = `http://127.0.0.1:${port}`
const apiPassword = randomBytes(32).toString('base64url')
const queue = '/api/gestao/fila'
const leads = '/api/leads'
const accounts = ['atendimento', 'corretor', 'operacao'].map(role => ({
  role, id: randomUUID(), token: randomBytes(32).toString('base64url'),
  email: `${role}-${randomUUID()}@example.invalid`, password: `Teste!${randomUUID()}Aa1`,
}))
const marker = randomUUID()
const input = {
  name: 'Cliente da triagem', email: `${marker}@example.invalid`, preference: 'email',
  intent: 'busca', period: 'qualquer', source: 'messenger', requestId: randomUUID(),
  message: `Pedido sintético ${marker}`,
  qualification: { city: 'corumba', kind: 'casa', budget: '150a300', timeframe: 'agora' },
}
const note = `Repasse conferido ${marker}`
const requestIds = [input.requestId]
const visitId = 'triagem-' + marker
let child

async function request(path, { method = 'GET', cookie, data, bearer, status = 200 } = {}) {
  const headers = { 'Content-Type': 'application/json', Origin: base }
  if (cookie) headers.Cookie = cookie
  if (bearer) headers.Authorization = `Bearer ${bearer}`
  const res = await fetch(base + path, {
    method, headers, body: JSON.stringify(data), redirect: 'error', signal: AbortSignal.timeout(15000),
  })
  assert.ok([status].flat().includes(res.status), `${method} ${path} retornou HTTP ${res.status}`)
  return res
}

async function activate({ role, id, token, email, password }) {
  const hash = createHash('sha256').update(token).digest('hex')
  await db.query(`INSERT INTO "LeadAccess" (id, role, "inviteHash", "inviteUntil")
    VALUES ($1, $2, $3, now() + interval '15 minutes')`, [id, role, hash])
  const response = await request('/api/gestao/sessao', {
    method: 'POST', data: { action: 'ativar', email, password, token },
  })
  const session = response.headers.getSetCookie().find(value => /;\s*httponly/i.test(value))
  assert.ok(session, 'Sessão protegida ausente')
  return session.split(';')[0]
}

const read = async cookie => (await request(queue + '?filter=todos', { cookie })).json()
const legacy = async () => (await request(leads + '?search=' + marker, { bearer: apiPassword })).json()
const intake = (cookie, enabled, status) => request(queue, { method: 'PUT', data: { enabled }, cookie, status })
const submit = (data, status) => request(leads, { method: 'POST', data, status })
const denied = [403, 404, 409]
function assertHidden(result, id) {
  const body = JSON.stringify(result)
  for (const value of [marker, id, input.name]) assert.ok(!body.includes(value), 'Dados fora da fila autorizada')
}

await db.connect()
try {
  assert.equal((await db.query('SELECT 1 FROM "LeadAccess" LIMIT 1')).rowCount, 0, 'Já há contas de gestão')
  await new Promise((done, reject) => {
    const server = createServer()
    server.once('error', reject)
    server.listen(port, '127.0.0.1', () => server.close(done))
  })
  child = spawn(process.execPath, ['node_modules/next/dist/bin/next', 'start',
    '--hostname', '127.0.0.1', '--port', String(port)], {
    env: {
      PATH: process.env.PATH, NODE_ENV: 'production', NEXT_TELEMETRY_DISABLED: '1',
      DATABASE_URL: dbUrl.href, API_PASSWORD: apiPassword, NEXT_PUBLIC_SITE_URL: base,
      LEAD_EMAIL_ENABLED: '0', LEAD_INTAKE_DISABLED: '0', RESEND_API_KEY: '',
      PROMOTION_DISABLED: '0', CRECI_FEED_TOKEN: '', INDEXNOW_KEY: '',
    },
    stdio: 'ignore',
  })
  for (let i = 0; ; i++) {
    if (child.exitCode !== null || child.signalCode !== null || i === 100) throw new Error('Build Next indisponível')
    try { if ((await fetch(base + '/robots.txt', { redirect: 'error' })).ok) break } catch {}
    await delay(200)
  }

  const front = await activate(accounts[0])
  const broker = await activate(accounts[1])
  const metrics = await activate(accounts[2])
  assert.equal((await read(front)).desk, 'triagem')
  assert.equal((await read(broker)).desk, 'destino')
  assert.equal((await read(metrics)).desk, 'metricas')
  await request('/api/gestao/divulgacao', { cookie: front, status: 403 })
  await intake(broker, true, denied)
  await intake(metrics, true, denied)
  await intake(front, true)
  assert.equal((await (await request(leads + '/status')).json()).enabled, true)
  console.log('PASS triagem controla a entrada, sem acesso à divulgação')

  for (const qualification of [{ city: 'invalida' }, { budget: 100 }, { reference: 'MB-???' }, ['casa']]) {
    const requestId = randomUUID()
    requestIds.push(requestId)
    await submit({ ...input, qualification, requestId }, [400, 422])
  }
  const created = await (await submit(input, 201)).json()
  assert.match(created.protocol, /^MB-/)
  assert.equal((await (await submit(input, 200)).json()).protocol, created.protocol)
  const stored = await db.query('SELECT id, "ownerId" FROM "Lead" WHERE "requestId" = ANY($1::text[])', [requestIds])
  assert.equal(stored.rowCount, 1)
  assert.equal(stored.rows[0].ownerId, accounts[0].id)
  const { id } = stored.rows[0]
  const find = async cookie => (await read(cookie)).items.find(item => item.id === id)
  const fresh = await find(front)
  assert.equal(fresh.protocol, created.protocol)
  assert.equal(fresh.privateIntake, true)
  assert.equal(fresh.handoffAt, null)
  assert.equal(fresh.source, 'messenger')
  assert.deepEqual(fresh.qualification, input.qualification)
  assert.equal(fresh.priority, 'Quer conversar agora')
  console.log('PASS validação das preferências, origem, classificação e protocolo único')

  assertHidden(await read(broker), id)
  assertHidden(await read(metrics), id)
  assertHidden(await legacy(), id)
  assert.equal((await legacy()).total, 0)
  const patch = (cookie, data, status) => request(leads + '/' + id, { method: 'PATCH', cookie, data, status })
  const handoff = version => ({ action: 'repassar', version, note })
  const take = { stage: 'assumido', version: fresh.version }
  await patch(broker, take, denied)
  await patch(metrics, take, denied)
  await patch(front, take)
  await patch(front, take, 409)
  const taken = await find(front)
  assert.equal(taken.stage, 'assumido')
  assert.equal(taken.firstReplyAt, null)
  await patch(front, handoff(taken.version), [400, 409, 422])
  await patch(front, { stage: 'respondido', version: taken.version })
  const answered = await find(front)
  assert.ok(answered.firstReplyAt)
  assertHidden(await read(broker), id)
  assertHidden(await legacy(), id)
  await patch(front, handoff(taken.version), 409)
  await patch(broker, handoff(answered.version), denied)
  await patch(metrics, handoff(answered.version), denied)
  console.log('PASS dados privados, resposta humana e revisão vigente obrigatórias antes do repasse')

  await patch(front, handoff(answered.version))
  await patch(front, handoff(answered.version), denied)
  assertHidden(await read(front), id)
  assertHidden(await read(metrics), id)
  const received = await find(broker)
  assert.ok(received.handoffAt)
  assert.equal(received.email, input.email)
  assert.deepEqual(received.qualification, input.qualification)
  assert.equal(received.history.filter(event => event.note?.includes(note)).length, 1)
  const app = await legacy()
  assert.equal(app.total, 1)
  assert.equal(app.leads[0].id, id)
  assert.equal(app.leads[0].email, input.email)
  assert.ok(!JSON.stringify(app).includes(note), 'O aplicativo recebeu a nota interna')
  const followUp = { stage: 'assumido', version: received.version }
  await patch(front, followUp, denied)
  await patch(broker, followUp)
  assert.equal((await find(broker)).version, received.version + 1)
  assert.ok((await find(broker)).nextAt)
  await patch(broker, { stage: 'respondido', version: received.version + 1 })
  const completed = await find(broker)
  assert.equal(completed.firstReplyAt, answered.firstReplyAt)
  assert.equal(completed.nextAt, null)
  console.log('PASS resposta do corretor encerra o lembrete sem apagar a primeira resposta da triagem')
  // Um formulário aberto antes de uma reserva não pode registrar uma visita obsoleta.
  await db.query(`INSERT INTO "Property" (id, slug, title, purpose, type, city, "citySlug",
    neighborhood, price, "shortDescription", "longDescription", "totalArea", "coverImageUrl",
    tags, "siteVisible", status, "whatsappMessage", "updatedAt")
    VALUES ($1,$1,'Casa de teste','venda','casa','corumba','corumba','Centro',275000,'Teste',
      'Apenas teste',150,'/memory-fixtures/0.jpg','{}',true,'disponivel','Teste',now())`, [visitId])
  const central = '/api/gestao/divulgacao'
  const listing = (await (await request(central, { cookie: broker })).json()).items.find(i => i.id === visitId)
  assert.ok(listing)
  await request(central, { cookie: broker, method: 'POST', data: {
    action: 'aprovar', id: visitId, version: listing.version, revision: listing.revision,
    authorized: true, checked: true, channels: ['facebook'], days: 1, financing: 'desconhecido', release: true,
  } })
  const url = '/atendimento?ref=grupo&imovel=' + listing.code + '&pedido=visita'
  assert.match(await (await request(url)).text(), /Ver fotos e detalhes/)
  const visit = { ...input, intent: 'visita', source: 'grupo', qualification: { reference: listing.code },
    email: `visita-${marker}@example.invalid`, requestId: randomUUID() }
  requestIds.push(visit.requestId)
  await submit(visit, 201)
  const row = (await read(front)).items.find(i => i.qualification?.reference === listing.code)
  assert.equal(row.priority, 'Pedido de visita')
  assert.equal(row.source, 'grupo')
  assert.equal(row.property.slug, visitId)
  assert.ok(!(await read(broker)).items.some(i => i.id === row.id))
  await db.query(`UPDATE "Property" SET status='reservado' WHERE id=$1`, [visitId])
  assert.doesNotMatch(await (await request(url)).text(), /Ver fotos e detalhes/)
  await submit(visit, 200)
  for (const reference of [listing.code, 'MB99']) {
    const requestId = randomUUID()
    requestIds.push(requestId)
    await submit({ ...visit, requestId, qualification: { reference } }, 409)
  }
  console.log('PASS visita vinculada por referência na triagem, sem duplicar nem aceitar imóvel reservado ou ausente')
  await intake(front, false)
  assert.equal((await (await request(leads + '/status')).json()).enabled, false)
  console.log('PASS repasse único com histórico, troca de acesso e pausa da triagem')
} finally {
  if (child && child.exitCode === null && child.signalCode === null) {
    await new Promise(done => {
      child.once('exit', done)
      child.kill('SIGTERM')
      setTimeout(() => child.kill('SIGKILL'), 5000).unref()
    })
  }
  try {
    await db.query('DELETE FROM "Lead" WHERE "requestId" = ANY($1::text[])', [requestIds])
    await db.query('DELETE FROM "PromotionEvent" WHERE "propertyId" = $1', [visitId])
    await db.query('DELETE FROM "Promotion" WHERE "propertyId" = $1', [visitId])
    await db.query('DELETE FROM "Property" WHERE id = $1', [visitId])
    await db.query('DELETE FROM "LeadAccess" WHERE id = ANY($1::text[])', [accounts.map(a => a.id)])
    await db.query('DELETE FROM "User" WHERE email = ANY($1::text[])', [accounts.map(a => a.email)])
  } finally {
    await db.end()
  }
}
