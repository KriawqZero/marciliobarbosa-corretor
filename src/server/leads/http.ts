import 'server-only'
import { createHash, randomBytes } from 'node:crypto'
import { NextResponse } from 'next/server'

export class RequestError extends Error {
  constructor(message: string, readonly status = 400) { super(message) }
}

export const json = (data: unknown, status = 200) => NextResponse.json(data, {
  status, headers: { 'Cache-Control': 'private, no-store', 'X-Robots-Tag': 'noindex' },
})

export function failure(error: unknown) {
  if (error instanceof RequestError) return json({ error: error.message }, error.status)
  // Não registrar corpo, credenciais ou detalhes de consultas.
  console.error('[atendimento] falha interna', error instanceof Error ? error.name : 'erro')
  return json({ error: 'Serviço indisponível. Tente novamente em instantes.' }, 503)
}

export function localHost(req: Request) {
  return /^(localhost|127\.0\.0\.1)(:\d+)?$/.test(req.headers.get('host') || '')
}

export async function body(req: Request, requireOrigin = true) {
  const origin = req.headers.get('origin')
  const host = req.headers.get('host')
  if ((requireOrigin || origin) && origin !== `${localHost(req) ? 'http' : 'https'}://${host}`) {
    throw new RequestError('Origem não autorizada.', 403)
  }
  if (req.headers.get('content-type')?.split(';')[0].trim() !== 'application/json') {
    throw new RequestError('Envie os dados em JSON.', 415)
  }
  const reader = req.body?.getReader()
  if (!reader) throw new RequestError('Dados ausentes.')
  let size = 0
  const chunks: Uint8Array[] = []
  while (true) {
    const { value, done } = await reader.read()
    if (done) break
    size += value.byteLength
    if (size > 8192) {
      await reader.cancel()
      throw new RequestError('Dados muito longos.', 413)
    }
    chunks.push(value)
  }
  try {
    const data: unknown = JSON.parse(Buffer.concat(chunks).toString('utf8'))
    if (data && typeof data === 'object' && !Array.isArray(data)) return data as Record<string, unknown>
  } catch { /* mesma mensagem para JSON inválido e campos ausentes */ }
  throw new RequestError('Confira os dados enviados.')
}

const salt = randomBytes(32)
const attempts = new Map<string, { count: number, expires: number }>()
const interval = 14 * 60 * 1000
const cleanup = setInterval(() => {
  for (const [key, value] of attempts) if (value.expires <= Date.now()) attempts.delete(key)
}, 60_000)
cleanup.unref()

// Limite por processo. Não confiar no primeiro IP de uma cadeia encaminhada pelo cliente.
export function limit(req: Request, scope: string, max: number, subject?: string) {
  const ip = req.headers.get('x-forwarded-for')?.split(',').at(-1)?.trim() || req.headers.get('x-real-ip') || 'local'
  const key = createHash('sha256').update(salt).update(scope + ':' + (subject || ip)).digest('hex')
  const bucket = attempts.get(key)
  if (!bucket || bucket.expires <= Date.now()) {
    if (!bucket && attempts.size >= 12_000) throw new RequestError('Tente mais tarde.', 429)
    attempts.set(key, { count: 1, expires: Date.now() + interval })
  } else if (++bucket.count > max) {
    throw new RequestError('Muitas tentativas. Aguarde alguns minutos e tente novamente.', 429)
  }
}

export const isEmail = (s: string) => s.length <= 180 && /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(s)
