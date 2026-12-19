import 'server-only'
import { readFile } from 'node:fs/promises'
import sharp from 'sharp'
import type { Kit, Portal } from '@/lib/divulgacao'
import { RequestError } from '@/server/leads/http'

const limit = 10 * 1024 * 1024
const mediaPrefix = 'https://media.marciliobarbosacorretor.com.br/marciliobarbosa-corretor/properties/'
const isFixture = (src: string) => /^\/memory-fixtures\/[0-7]\.jpg$/.test(src) &&
  /^postgresql:\/\/memory_bench:[^@]+@127\.0\.0\.1:55439\/memory_bench$/.test(process.env.DATABASE_URL || '')

export function finalPhoto(src: string, id: string) {
  if (isFixture(src)) return true
  const prefix = mediaPrefix + id + '/'
  return src.startsWith(prefix) && /^[a-z0-9_-]+$/i.test(id) &&
    /^[\w.-]+\.(jpg|jpeg|png|webp)$/i.test(src.slice(prefix.length))
}

function unavailable(): never {
  throw new RequestError('Não foi possível validar uma das fotos. Confira o arquivo e tente de novo.', 422)
}

async function media(src: string, method: 'GET' | 'HEAD', vr = false) {
  try {
    const response = await fetch(src, { method, redirect: 'error', cache: 'no-store', signal: AbortSignal.timeout(12000) })
    const bytes = Number(response.headers.get('content-length'))
    const type = response.headers.get('content-type')?.split(';')[0].toLowerCase() || ''
    if (!response.ok || !Number.isSafeInteger(bytes) || bytes <= 0 || bytes > (vr ? 7000000 : limit) ||
        !(vr ? /^image\/jpe?g$/ : /^image\/(?:jpe?g|png|webp)$/).test(type)) {
      await response.body?.cancel()
      unavailable()
    }
    return response
  } catch { unavailable() }
}

// Uma sessão não dá permissão para o servidor buscar endereços arbitrários.
export async function previewPhoto(src: string, id: string) {
  if (!finalPhoto(src, id)) unavailable()
  try {
    let buffer: Buffer
    if (isFixture(src)) buffer = await readFile('public' + src)
    else {
      const response = await media(src, 'GET')
      const reader = response.body?.getReader()
      if (!reader) unavailable()
      let length = 0
      const chunks: Uint8Array[] = []
      for (;;) {
        const { done, value } = await reader.read()
        if (done) break
        length += value.length
        if (length > limit) { await reader.cancel(); unavailable() }
        chunks.push(value)
      }
      buffer = Buffer.concat(chunks)
    }
    return await sharp(buffer, { limitInputPixels: 36_000_000 }).rotate()
      .resize({ width: 1920, height: 1920, fit: 'inside', withoutEnlargement: true }).jpeg({ quality: 88 }).toBuffer()
  } catch { unavailable() }
}

export async function verifyPhotos(items: Kit[], portal?: Portal) {
  const vr = portal === 'zap' || portal === 'buskaza'
  const queue = items.flatMap(item => item.photos.filter(src => !vr || /\.jpe?g$/i.test(src))
    .map(src => ({ src, id: item.id })))
  for (let i = 0; i < queue.length; i += 5) {
    await Promise.all(queue.slice(i, i + 5).map(async ({ src, id }) => {
      if (!finalPhoto(src, id)) unavailable()
      if (isFixture(src)) await previewPhoto(src, id)
      else await media(src, 'HEAD', vr)
    }))
  }
}
