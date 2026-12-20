// Não incluir dados de contato, texto livre, identificadores ou credenciais no relatório.
import pg from 'pg'

const site = 'https://marciliobarbosacorretor.com.br'
async function get(path) {
  return fetch(site + path, { cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(12000) })
}

async function publicStatus() {
  const [status, page, desk] = await Promise.all([
    get('/api/leads/status'), get('/atendimento?ref=facebook'), get('/api/gestao/fila'),
  ])
  return {
    formulario: status.ok && (await status.json()).enabled === true,
    pagina: page.ok && (await page.text()).includes('Atendimento em Corumbá e Ladário'),
    filaPrivada: desk.status === 401,
  }
}

async function report() {
  if (!process.env.DATABASE_URL) throw new Error()
  const db = new pg.Client({ connectionString: process.env.DATABASE_URL, connectionTimeoutMillis: 10000 })
  await db.connect()
  try {
    await db.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY')
    await db.query("SET LOCAL statement_timeout = '6s'")
    await db.query("SET LOCAL TIME ZONE 'UTC'")
    const { rows: [triagem] } = await db.query(`
      SELECT enabled AND NOT disabled AS aberta, "userId" IS NOT NULL AS ativada,
        "inviteUntil" AT TIME ZONE 'UTC' AS "validadeConvite"
      FROM "LeadAccess" WHERE role = 'atendimento'`)
    const { rows: [fila] } = await db.query(`
      SELECT count(*)::int AS abertos,
        count(*) FILTER (WHERE stage='novo')::int AS novos,
        count(*) FILTER (WHERE "firstReplyAt" IS NULL)::int AS "semResposta",
        count(*) FILTER (WHERE "nextAt" <= now())::int AS atrasados,
        count(*) FILTER (WHERE "firstReplyAt" IS NULL AND intent='visita')::int AS visitas,
        count(*) FILTER (WHERE "firstReplyAt" IS NULL AND qualification->>'timeframe'='agora')::int AS urgentes,
        count(*) FILTER (WHERE source IN ('facebook','messenger','marketplace'))::int AS "viaFacebook",
        max("createdAt") AT TIME ZONE 'UTC' AS ultimo, min("nextAt") AT TIME ZONE 'UTC' AS "proximoRetorno"
      FROM "Lead" WHERE NOT test AND "privateIntake" AND "handoffAt" IS NULL
      AND stage NOT IN ('fechado','encerrado')`)
    const { rows: [carteira] } = await db.query(`
      WITH campanha AS (
        SELECT p."expiresAt", p."approvedForRelease" AND NOT p.paused AND p."expiresAt" > now()
          AND 'facebook' = ANY(p.channels) AND i."siteVisible" AND i.status='disponivel' AS vigente,
          EXISTS (SELECT 1 FROM "PromotionTarget" t WHERE t."propertyId"=p."propertyId"
            AND t."publishedVersion" IS NOT NULL) AS publicada
        FROM "Promotion" p LEFT JOIN "Property" i ON i.id=p."propertyId"
      )
      SELECT count(*) FILTER (WHERE vigente)::int AS vigentes,
        min("expiresAt") FILTER (WHERE vigente) AT TIME ZONE 'UTC' AS "primeiroVencimento",
        count(*) FILTER (WHERE publicada AND vigente IS NOT TRUE)::int AS "conferirRetirada"
      FROM campanha`)
    return { triagem: triagem ?? null, fila, carteira }
  } finally { await db.end() }
}

const [web, banco] = await Promise.all([
  publicStatus().catch(() => null),
  report().catch(() => null),
])
console.log(JSON.stringify({ web, banco }))
if (!web || !banco || !web.filaPrivada || !web.pagina || web.formulario !== banco.triagem?.aberta) process.exitCode = 1
