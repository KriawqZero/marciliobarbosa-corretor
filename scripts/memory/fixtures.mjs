import { mkdir, writeFile } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import pg from 'pg'
import sharp from 'sharp'

// Deliberately refuses any database other than the disposable local benchmark.
export function benchmarkDatabase() {
  const value = process.env.DATABASE_URL
  const url = new URL(value)
  if (url.hostname !== '127.0.0.1' || url.port !== '55439' ||
      url.pathname !== '/memory_bench' || url.username !== 'memory_bench') {
    throw new Error('Use only the disposable memory_bench database at 127.0.0.1:55439')
  }
  return value
}

const db = new pg.Client({ connectionString: benchmarkDatabase() })
await db.connect()
try {
  // Texture + gradients, generated deterministically; no actual property photos.
  await mkdir('public/memory-fixtures', { recursive: true })
  const manifest = []
  for (let image = 0; image < 8; image++) {
    const width = 3200, height = 2400
    const pixels = Buffer.alloc(width * height * 3)
    let state = image + 1
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        state = (Math.imul(state, 1664525) + 1013904223) >>> 0
        const noise = (state >>> 24) / 8
        const i = (y * width + x) * 3
        pixels[i] = (x / 20 + noise + image * 15) % 256
        pixels[i + 1] = (y / 15 + noise + image * 21) % 256
        pixels[i + 2] = ((x + y) / 30 + noise + image * 7) % 256
      }
    }
    const jpeg = await sharp(pixels, { raw: { width, height, channels: 3 } })
      .jpeg({ quality: 90 }).toBuffer()
    await writeFile(`public/memory-fixtures/${image}.jpg`, jpeg)
    manifest.push({ image, width, height, bytes: jpeg.length,
      sha256: createHash('sha256').update(jpeg).digest('hex') })
  }
  // Transaction + exact fixture IDs: do not touch unrelated rows, even locally.
  await db.query('BEGIN')
  for (let i = 0; i < 24; i++) {
    const id = `memory-fixture-${i}`
    await db.query('DELETE FROM "Property" WHERE id = $1', [id])
    await db.query(`INSERT INTO "Property" (id, slug, title, purpose, type, city,
      "citySlug", neighborhood, price, "shortDescription", "longDescription",
      "totalArea", "coverImageUrl", featured, "specialOpportunity", tags,
      "siteVisible", status, "whatsappMessage", "createdAt", "updatedAt")
      VALUES ($1, $2, $3, 'venda', 'casa', 'corumba', 'corumba', 'Centro',
        $4, 'Anúncio sintético para benchmark local', 'Dados sintéticos sem clientes reais',
        200, $5, $6, false, ARRAY['sintetico'], true, 'disponivel', 'Teste local',
        '2026-01-01'::timestamp + $7 * interval '1 hour', '2026-01-01')`,
    [id, id, `Casa sintética ${i}`, 200000 + i * 1000,
      `/memory-fixtures/${i % 8}.jpg`, i < 6, i])
    await db.query(`INSERT INTO "PropertyImage" (id, "sortOrder", src, alt,
      width, height, "propertyId", "createdAt", "updatedAt")
      VALUES ($1, 0, $2, 'Imagem sintética', 3200, 2400, $3, now(), now())`,
    [`memory-image-${i}`, `/memory-fixtures/${i % 8}.jpg`, id])
  }
  await db.query('COMMIT')
  await mkdir('benchmarks/memory', { recursive: true })
  await writeFile('benchmarks/memory/fixtures.json', JSON.stringify(manifest, null, 2) + '\n')
  console.log('Prepared 24 synthetic listings and 8 synthetic JPEGs; no remote storage used.')
} catch (error) {
  await db.query('ROLLBACK')
  throw error
} finally {
  await db.end()
}
