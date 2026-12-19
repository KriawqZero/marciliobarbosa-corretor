import { readFile, writeFile } from 'node:fs/promises'

const groups = {
  baseline: ['baseline-3', 'baseline-4'],
  next: ['next-1', 'next-2'],
  webp: ['webp-1', 'webp-2'],
  prisma: ['prisma-1', 'prisma-2'],
  combined: ['combined-1', 'combined-2'],
}
const data = {}
for (const [name, labels] of Object.entries(groups)) {
  const runs = await Promise.all(labels.map(label =>
    readFile(`benchmarks/memory/${label}/summary.json`, 'utf8').then(JSON.parse)))
  if (runs.some(run => run.failure)) throw new Error(`Incomplete run in ${name}`)
  const stage = (run, name) => run.stages.find(item => item.name === name)
  const range = values => ({ min: Math.min(...values), max: Math.max(...values),
    mean: values.reduce((sum, value) => sum + value, 0) / values.length })
  data[name] = {
    labels, version: runs[0].version, formats: runs[0].formats,
    peakRSSMiB: range(runs.map(run => run.maxRSSKiB / 1024)),
    idleBeforeRSSMiB: range(runs.map(run => stage(run, 'idle-before').memory.rss.median / 1048576)),
    idleAfterRSSMiB: range(runs.map(run => stage(run, 'idle-after').memory.rss.median / 1048576)),
    idleAfterHeapMiB: range(runs.map(run => stage(run, 'idle-after').memory.heapUsed.median / 1048576)),
    idleAfterExternalMiB: range(runs.map(run => stage(run, 'idle-after').memory.external.median / 1048576)),
    idleAfterArrayBuffersMiB: range(runs.map(run => stage(run, 'idle-after').memory.arrayBuffers.median / 1048576)),
    coldImageP95Ms: range(runs.map(run => stage(run, 'images-cold').latencyMs.p95)),
    warmImageP95Ms: range(runs.map(run => stage(run, 'images-warm').latencyMs.p95)),
    coldPageP95Ms: range(runs.map(run => stage(run, 'pages-cold').latencyMs.p95)),
    warmPageP95Ms: range(runs.map(run => stage(run, 'pages-warm').latencyMs.p95)),
    imageBytes: range(runs.map(run => stage(run, 'images-cold').bytes)),
    dbConnectionsAfterPages: range(runs.map(run => stage(run, 'pages-cold').dbConnections)),
    requests: runs.reduce((sum, run) => sum + run.requests.length, 0),
    errors: runs.reduce((sum, run) => sum + run.stages.reduce((sum, stage) => sum + stage.errors, 0), 0),
    runs: runs.map(run => ({ label: run.label, revision: run.revision })),
  }
}
await writeFile('benchmarks/memory/comparison.json', JSON.stringify(data, null, 2) + '\n')
for (const [name, row] of Object.entries(data)) {
  const show = metric => `${metric.min.toFixed(1)}–${metric.max.toFixed(1)}`
  console.log(`| ${name} | ${show(row.peakRSSMiB)} | ${show(row.idleAfterRSSMiB)} | ${show(row.coldImageP95Ms)} | ${show(row.warmImageP95Ms)} | ${row.imageBytes.mean} | ${show(row.dbConnectionsAfterPages)} | ${row.errors} |`)
}
