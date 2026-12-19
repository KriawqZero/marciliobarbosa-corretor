// Loaded only by the benchmark child with --import; no HTTP diagnostics endpoint.
import { appendFileSync } from 'node:fs'
if (process.env.MEMORY_SAMPLE_FILE) {
  const sample = () => appendFileSync(process.env.MEMORY_SAMPLE_FILE,
    JSON.stringify({ at: Date.now(), ...process.memoryUsage(),
      maxRSSKiB: process.resourceUsage().maxRSS }) + '\n')
  sample()
  setInterval(sample, 100).unref()
  process.on('exit', sample)
}
