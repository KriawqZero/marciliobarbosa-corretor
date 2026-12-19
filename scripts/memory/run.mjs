import { spawn, execFileSync } from 'node:child_process'
import { mkdir, open, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { createServer } from 'node:net'
import { availableParallelism, cpus, platform, release, totalmem } from 'node:os'
import { setTimeout as delay } from 'node:timers/promises'
import pg from 'pg'

const label = process.argv[2]
if (!/^[a-z0-9-]+$/.test(label || '')) throw new Error('Supply a simple run label')
const dbURL = new URL(process.env.DATABASE_URL)
if (dbURL.hostname !== '127.0.0.1' || dbURL.port !== '55439' ||
    dbURL.pathname !== '/memory_bench' || dbURL.username !== 'memory_bench') {
  throw new Error('Refusing a non-benchmark database')
}
const port = 4319
await new Promise((done, reject) => {
  const server = createServer()
  server.once('error', reject)
  server.listen(port, '127.0.0.1', () => server.close(done))
})
const output = resolve(`benchmarks/memory/${label}`)
await mkdir(output, { recursive: true })
// Cold disk caches, as well as a fresh process, for every run.
await rm('.next/cache/images', { recursive: true, force: true })
await rm('.next/cache/fetch-cache', { recursive: true, force: true })
for (const name of await readdir('.next/server/app/imovel')) {
  if (/^memory-fixture-[01]\./.test(name)) {
    await rm(resolve('.next/server/app/imovel', name), { recursive: true, force: true })
  }
}
const samplesFile = resolve(output, 'samples.jsonl')
await writeFile(samplesFile, '')
const log = await open(resolve(output, 'server.log'), 'w')
const config = JSON.parse(await readFile('.next/required-server-files.json', 'utf8')).config
const version = JSON.parse(await readFile('node_modules/next/package.json', 'utf8')).version
const env = {
  PATH: process.env.PATH,
  NODE_ENV: 'production', NEXT_TELEMETRY_DISABLED: '1',
  DATABASE_URL: dbURL.href,
  API_PASSWORD: 'synthetic-local-only', BCRYPT_SALT_ROUNDS: '4',
  NEXT_PUBLIC_SITE_URL: `http://127.0.0.1:${port}`,
  MEMORY_SAMPLE_FILE: samplesFile,
}
// Check DB availability before spawning Next, so a setup failure cannot leave
// an orphan server behind.
const db = new pg.Client({ connectionString: dbURL.href })
await db.connect()
const child = spawn(process.execPath, ['--import', resolve('scripts/memory/sample.mjs'),
  'node_modules/next/dist/bin/next', 'start', '--hostname', '127.0.0.1', '--port', String(port)],
{ env, stdio: ['ignore', log.fd, log.fd] })
const base = `http://127.0.0.1:${port}`
const stages = [], requests = []
async function connectionCount() {
  return (await db.query(`SELECT count(*)::int AS count FROM pg_stat_activity
    WHERE datname = 'memory_bench' AND pid <> pg_backend_pid()`)).rows[0].count
}
async function stage(name, task) {
  const start = Date.now()
  const firstRequest = requests.length
  await task()
  stages.push({ name, start, end: Date.now(), firstRequest,
    requestCount: requests.length - firstRequest, dbConnections: await connectionCount() })
  console.log(`${label}: ${name} complete`)
}
async function request(path, headers = {}) {
  const start = performance.now()
  try {
    const response = await fetch(base + path, { headers, signal: AbortSignal.timeout(120000) })
    const bytes = (await response.arrayBuffer()).byteLength
    const record = { path, accept: headers.Accept, status: response.status, bytes,
      ms: performance.now() - start, cache: response.headers.get('x-nextjs-cache'),
      contentType: response.headers.get('content-type') }
    requests.push(record)
    if (!response.ok) throw new Error(`HTTP ${response.status}: ${path}`)
  } catch (error) {
    if (requests.at(-1)?.path !== path) requests.push({ path, ms: performance.now() - start, error: String(error) })
    throw error
  }
}
async function concurrent(items, callback, concurrency = 4) {
  let next = 0
  await Promise.all(Array.from({ length: concurrency }, async () => {
    while (next < items.length) await callback(items[next++])
  }))
}
const pages = ['/', '/imoveis', '/imoveis/casas', '/imoveis?busca=sintetica',
  '/imovel/memory-fixture-0', '/imovel/memory-fixture-1', '/sitemap.xml', '/feed.xml',
  '/api/imovel', '/api/stats', '/api/leads']
const imageJobs = []
for (let image = 0; image < 8; image++) for (const width of [640, 1080, 1920]) {
  for (const accept of ['image/avif,image/webp', 'image/webp']) {
    imageJobs.push({ path: `/_next/image?url=%2Fmemory-fixtures%2F${image}.jpg&w=${width}&q=75`, accept })
  }
}
let failure
try {
  for (let i = 0; ; i++) {
    if (child.exitCode !== null || child.signalCode !== null || i === 150) throw new Error('Next failed to start; see server.log')
    try { if ((await fetch(base + '/robots.txt')).ok) break } catch {}
    await delay(200)
  }
  await stage('idle-before', () => delay(15000))
  const pageLoad = () => concurrent([...pages, ...pages, ...pages], path =>
    request(path, { Authorization: 'Bearer synthetic-local-only' }))
  await stage('pages-cold', pageLoad)
  const imageLoad = () => concurrent(imageJobs, job => request(job.path, { Accept: job.accept }))
  await stage('images-cold', imageLoad)
  await stage('images-warm', imageLoad)
  await stage('pages-warm', pageLoad)
  await stage('idle-after', () => delay(30000))
} catch (error) {
  failure = String(error)
} finally {
  child.kill('SIGTERM')
  await new Promise(done => {
    if (child.exitCode !== null || child.signalCode !== null) return done()
    child.once('exit', done)
    setTimeout(() => child.kill('SIGKILL'), 5000).unref()
  })
  await log.close()
  await db.end()
}
const samples = (await readFile(samplesFile, 'utf8')).trim().split('\n').filter(Boolean).map(JSON.parse)
const quantile = (values, p) => values.sort((a, b) => a - b)[Math.min(values.length - 1, Math.floor(values.length * p))] ?? null
for (const stage of stages) {
  const memory = samples.filter(sample => sample.at >= stage.start && sample.at <= stage.end)
  const records = requests.slice(stage.firstRequest, stage.firstRequest + stage.requestCount)
  stage.durationMs = stage.end - stage.start
  stage.memory = Object.fromEntries(['rss', 'heapUsed', 'heapTotal', 'external', 'arrayBuffers'].map(key =>
    [key, { median: quantile(memory.map(row => row[key]), 0.5),
      peak: memory.length ? Math.max(...memory.map(row => row[key])) : null,
      end: memory.at(-1)?.[key] ?? null }]))
  stage.latencyMs = { p50: quantile(records.map(r => r.ms), 0.5), p95: quantile(records.map(r => r.ms), 0.95) }
  stage.bytes = records.reduce((sum, row) => sum + (row.bytes || 0), 0)
  stage.errors = records.filter(row => row.error || row.status !== 200).length
  stage.cache = records.reduce((counts, row) => ({ ...counts, [row.cache || 'none']: (counts[row.cache || 'none'] || 0) + 1 }), {})
  stage.formats = [...new Set(records.map(row => row.contentType))]
}
const result = { label, failure, version, formats: config.images.formats,
  revision: execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim(),
  dirty: execFileSync('git', ['status', '--short'], { encoding: 'utf8' }).trim(),
  environment: { node: process.version, platform: platform(), kernel: release(),
    cpu: cpus()[0].model, logicalCPUs: cpus().length, availableCPUs: availableParallelism(), totalRAMBytes: totalmem(),
    sharp: JSON.parse(await readFile('node_modules/sharp/package.json', 'utf8')).version,
    react: JSON.parse(await readFile('node_modules/react/package.json', 'utf8')).version,
    allocatorTuning: 'none; no V8 heap cap; default sharp concurrency' },
  maxRSSKiB: Math.max(...samples.map(row => row.maxRSSKiB)), stages, requests }
await writeFile(resolve(output, 'summary.json'), JSON.stringify(result, null, 2) + '\n')
console.log(JSON.stringify({ label, version, failure, maxRSSMiB: result.maxRSSKiB / 1024 }))
if (failure) process.exitCode = 1
