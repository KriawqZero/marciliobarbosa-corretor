import 'server-only'
import { randomBytes } from 'node:crypto'
import { requirePrisma } from '@/lib/prisma'
import { gallery, version } from '@/server/divulgacao/versao'
import { leadSources as sources } from '@/lib/lead-source'
import { BROKER_OPENING_HOURS } from '@/lib/constants'
import { RequestError, isEmail } from './http'
import { qualification } from './qualification'
import { emailAlerts } from './notify'

const intents = { visita: 'Quero visitar o imóvel.', duvida: 'Gostaria de tirar uma dúvida.',
  busca: 'Estou procurando um imóvel.', anunciar: 'Quero anunciar meu imóvel.' }
const closed = () => new RequestError('O formulário está pausado. Use os contatos diretos do corretor.', 503)
export const paused = () => process.env.LEAD_INTAKE_DISABLED === '1'

export async function accepting() {
  if (paused()) return false
  // Uma triagem pausada ou bloqueada nunca redireciona pedidos ao corretor.
  const accounts = await requirePrisma().leadAccess.findMany({
    where: { role: { in: ['atendimento', 'corretor'] } },
    select: { role: true, enabled: true, disabled: true, userId: true },
  })
  const owner = accounts.find(a => a.role === 'atendimento') ?? accounts[0]
  return !!owner && !owner.disabled && owner.enabled && (owner.role === 'atendimento' || !!owner.userId)
}

function field(value: unknown, max: number) {
  if (value === undefined || value === null) return ''
  if (typeof value !== 'string' || value.length > max || value.includes('\0')) {
    throw new RequestError('Confira o formato e o tamanho dos dados.')
  }
  return value.trim()
}

export function validate(data: Record<string, unknown>) {
  const name = field(data.name, 80)
  const requestId = field(data.requestId, 36)
  const intent = field(data.intent, 16)
  const period = field(data.period, 12) || 'qualquer'
  const source = field(data.source, 24).toLowerCase()
  const message = field(data.message, 1000)
  const propertyId = field(data.propertyId, 80) || null
  if (!/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(requestId) || data.website) {
    throw new RequestError('Atualize a página e tente novamente.')
  }
  if (name.length < 2 || !/\p{L}/u.test(name) || /[\r\n]/.test(name)) {
    throw new RequestError('Informe seu primeiro nome.')
  }
  if (!Object.hasOwn(intents, intent) || !['qualquer', 'manha', 'tarde'].includes(period)) {
    throw new RequestError('Selecione um pedido e um período válidos.')
  }
  const email = data.preference === 'email' ? field(data.email, 180).toLowerCase() : null
  const raw = field(data.phone, 24)
  const digits = raw.replace(/\D/g, '')
  const phone = data.preference === 'telefone' ? (digits.length > 11 ? '+' + digits : digits) : null
  if (phone !== null) {
    if (!/^[+()\s.\d-]+$/.test(raw) || !/^(55)?[1-9]{2}\d{8,9}$/.test(digits)) {
      throw new RequestError('Informe o telefone com DDD.')
    }
  } else if (!email || !isEmail(email)) {
    throw new RequestError('Informe um e-mail válido para o retorno.')
  }
  const preferences = qualification(data.qualification)
  if (intent === 'visita' && !propertyId && !preferences?.reference) throw new RequestError('Escolha o imóvel para a visita.')
  if (preferences?.reference && (propertyId || intent === 'anunciar')) throw new RequestError('Confira a referência do anúncio.')
  return { ...(preferences && { qualification: preferences }), name, requestId, phone, email, intent, period, propertyId, source: sources.has(source) ? source : 'site',
    message: message || intents[intent as keyof typeof intents] }
}

const workClock = new Intl.DateTimeFormat('en-US', {
  timeZone: 'America/Campo_Grande', weekday: 'long', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
})

// Usar 15 minutos úteis dentro do período pedido. Não prometer o prazo ao visitante.
export function nextDeadline(period: string, now = new Date()) {
  let remaining = 15
  let time = now.getTime()
  for (let i = 0; i < 9; i++) {
    const parts = Object.fromEntries(workClock.formatToParts(new Date(time)).map(p => [p.type, p.value]))
    const window = BROKER_OPENING_HOURS.find(slot => slot.days.includes(parts.weekday))
    const minute = Number(parts.hour) * 60 + Number(parts.minute)
    if (window) {
      const start = Math.max(minute, Number(window.opens.split(':')[0]) * 60, period === 'tarde' ? 720 : 0)
      const end = Math.min(Number(window.closes.split(':')[0]) * 60, period === 'manha' ? 720 : 1440)
      if (end - start >= remaining) return new Date(time + (start - minute + remaining) * 60_000)
      remaining -= Math.max(0, end - start)
    }
    time += (1440 - minute) * 60_000
  }
  throw new Error('Expediente não configurado')
}

export async function receive(input: ReturnType<typeof validate>, test: boolean) {
  const db = requirePrisma()
  if (paused() && !test) throw closed()
  const duplicate = async () => {
    const previous = await db.lead.findUnique({
      where: { requestId: input.requestId }, select: { protocol: true, test: true },
    })
    if (previous?.protocol && previous.test === test) return { protocol: previous.protocol, created: false }
    return null
  }
  const previous = await duplicate()
  if (previous) return previous
  try {
    return await db.$transaction(async tx => {
      // A pausa e os envios concorrentes respeitam a ordem de gravação no banco.
      const accounts = await tx.$queryRaw<{id:string, role:string, enabled:boolean, disabled:boolean, userId:string|null}[]>`
        SELECT id, role, enabled, disabled, "userId" FROM "LeadAccess"
        WHERE role IN ('corretor', 'atendimento') ORDER BY role FOR SHARE`
      const owner = (!test && accounts.find(a => a.role === 'atendimento')) || accounts.find(a => a.role === 'corretor')
      const privateIntake = owner?.role === 'atendimento'
      if (!owner || owner.disabled || (!privateIntake && !owner.userId) || (!test && !owner.enabled)) throw closed()
      let propertyId = input.propertyId
      if (input.qualification?.reference) {
        // A referência é fornecida pelo visitante. Nunca confirmar a existência de rascunhos.
        // A seleção pode ter mudado entre abrir o anúncio e enviar o formulário.
        const [linked] = process.env.PROMOTION_DISABLED === '1' ? [] :
          await tx.$queryRaw<{propertyId: string; approvedVersion: string}[]>`
            SELECT p."propertyId", p."approvedVersion" FROM "Promotion" p
            JOIN "Property" i ON i.id = p."propertyId"
            WHERE p.code = ${input.qualification.reference} AND p."approvedForRelease" AND NOT p.paused
              AND p."expiresAt" > (now() AT TIME ZONE 'UTC') AND 'facebook' = ANY(p.channels)
              AND i."siteVisible" AND i.status = 'disponivel' AND i.purpose = 'venda'
            FOR SHARE OF i, p`
        if (linked) {
          const item = await tx.property.findUnique({ where: { id: linked.propertyId }, include: gallery })
          if (item && version(item) === linked.approvedVersion) propertyId = item.id
        }
        if (input.intent === 'visita' && !propertyId) {
          throw new RequestError('Não foi possível confirmar essa oferta. Atualize a página para ver outras opções.', 409)
        }
      }
      if (input.propertyId) {
        const available = await tx.$queryRaw<{id:string}[]>`
          SELECT id FROM "Property" WHERE id = ${propertyId} AND status = 'disponivel' AND "siteVisible" FOR SHARE`
        if (!available.length) throw new RequestError('Esse imóvel não está disponível. Atualize a página para ver outras opções.', 409)
      }
      const protocol = (test ? 'TESTE-' : 'MB-') + randomBytes(6).toString('hex').toUpperCase()
      await tx.lead.create({
        data: { ...input, propertyId, privateIntake, protocol, ownerId: owner.id, test, nextAt: nextDeadline(input.period),
          history: { create: { stage: 'novo' } },
          ...(!privateIntake && !test && emailAlerts() ? { alert: { create: {} } } : {}) },
        select: { id: true },
      })
      return { protocol, created: true }
    })
  } catch (error) {
    if (error && typeof error === 'object' && 'code' in error && error.code === 'P2002') {
      const repeated = await duplicate()
      if (repeated) return repeated
    }
    throw error
  }
}
