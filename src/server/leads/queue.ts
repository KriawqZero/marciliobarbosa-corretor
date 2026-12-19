import 'server-only'
import { requirePrisma } from '@/lib/prisma'
import { RequestError } from './http'
import { accepting, nextDeadline, paused } from './intake'
import { emailAlerts } from './notify'

const closed = ['fechado', 'encerrado']
const replied = ['respondido', 'visita_confirmada', 'visita_realizada', 'proposta', 'fechado']
const stages = ['novo', 'assumido', 'visita_solicitada', 'encerrado', ...replied]

export async function queue(role: string, params: URLSearchParams) {
  const db = requirePrisma()
  const filters = {
    todos: {}, testes: { test: true }, novos: { stage: 'novo' },
    atrasados: { nextAt: { lt: new Date() }, stage: { notIn: closed } },
    abertos: { stage: { notIn: closed } }, encerrados: { stage: { in: closed } },
  }
  const filter = params.get('filter') || 'abertos'
  const page = Number(params.get('page') || 1)
  if (!Object.hasOwn(filters, filter) || !Number.isInteger(page) || page < 1 || page > 100000) {
    throw new RequestError('Filtro ou página inválida.')
  }
  if (filter === 'testes' && role !== 'corretor') throw new RequestError('Acesso exclusivo do corretor.', 403)
  const take = 15
  const where = { test: false, ...filters[filter as keyof typeof filters] }
  // Agregados da operação excluem pedidos de teste. Não selecionar PII para a operação.
  const summaryFilter = { test: false }
  const [enabled, total, novos, atrasados, encerrados, sources] = await Promise.all([
    accepting(), db.lead.count({ where: summaryFilter }),
    db.lead.count({ where: { ...summaryFilter, ...filters.novos } }),
    db.lead.count({ where: { ...summaryFilter, ...filters.atrasados } }),
    db.lead.count({ where: { ...summaryFilter, ...filters.encerrados } }),
    db.lead.groupBy({ by: ['source'], where: summaryFilter, _count: { _all: true } }),
  ])
  const testes = role === 'corretor' ? await db.lead.count({ where: { test: true } }) : 0
  const counts = { total, novos, atrasados, encerrados, abertos: total - encerrados, testes }
  const quantity = filter === 'todos' ? total : counts[filter as keyof typeof counts]
  const items = role !== 'corretor' ? [] : await db.lead.findMany({
    where, take, skip: (page - 1) * take, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    select: {
      id: true, protocol: true, name: true, phone: true, email: true, source: true, intent: true,
      period: true, message: true, stage: true, test: true, nextAt: true, createdAt: true,
      firstReplyAt: true, version: true,
      property: { select: { title: true, slug: true, status: true } },
      history: { orderBy: { createdAt: 'desc' }, select: { stage: true, note: true, createdAt: true } },
    },
  })
  return { role, enabled, emailAlerts: emailAlerts(), counts, page, pages: Math.ceil(quantity / take),
    bySource: Object.fromEntries(sources.map(s => [s.source, s._count._all])),
    items: items.map(item => ({ ...item, protocol: item.protocol || 'Cadastro anterior' })) }
}

export async function setIntake(id: string, enabled: unknown) {
  if (typeof enabled !== 'boolean') throw new RequestError('Indique se deseja receber pedidos.')
  if (enabled && paused()) throw new RequestError('O atendimento está pausado no servidor.', 409)
  await requirePrisma().leadAccess.update({
    where: { id, role: 'corretor', disabled: false }, data: { enabled },
  })
  return { enabled }
}

export async function updateLead(ownerId: string, id: string, data: Record<string, unknown>) {
  const { stage, version, nextAt, note } = data
  if (typeof stage !== 'string' || !stages.includes(stage) || typeof version !== 'number' ||
      !Number.isSafeInteger(version) || version < 0 || version > 2147483646) {
    throw new RequestError('Etapa ou versão inválida.')
  }
  if (note != null && (typeof note !== 'string' || note.length > 500 || note.includes('\0'))) {
    throw new RequestError('Use até 500 caracteres na observação.')
  }
  const text = typeof note === 'string' ? note.trim() : ''
  if (!text && stage === 'encerrado') throw new RequestError('Informe o motivo do encerramento.')
  const next = typeof nextAt === 'string' ? new Date(nextAt) : null
  if (nextAt != null && (!next || !Number.isFinite(next.getTime()) || next <= new Date() || !String(nextAt).endsWith('Z'))) {
    throw new RequestError('Informe um horário futuro.')
  }
  const conflict = new RequestError('Este pedido mudou. Abra a versão mais recente antes de salvar.', 409)
  return requirePrisma().$transaction(async tx => {
    const current = await tx.lead.findUnique({ where: { id },
      select: { version: true, firstReplyAt: true, stage: true, nextAt: true, period: true, propertyId: true } })
    if (!current) throw new RequestError('Pedido não encontrado.', 404)
    if (version !== current.version) throw conflict
    if (stage === 'novo' && current.stage !== 'novo') throw new RequestError('Para reabrir, selecione Em atendimento.')
    if (stage === 'visita_confirmada' && current.stage !== stage) {
      const rows = current.propertyId && await tx.$queryRaw<{ id: string }[]>`
        SELECT id FROM "Property" WHERE id = ${current.propertyId} AND status = 'disponivel' AND "siteVisible" FOR SHARE`
      if (!rows || !rows.length) throw new RequestError('Não há imóvel disponível vinculado para confirmar esta visita.', 409)
    }
    const firstReply = !current.firstReplyAt && replied.includes(stage)
    const fallback = closed.includes(current.stage) ? nextDeadline(current.period) :
      firstReply ? null : current.nextAt
    const update = await tx.lead.updateMany({ where: { id, version }, data: {
      stage, ownerId, version: { increment: 1 }, firstReplyAt: firstReply ? new Date() : current.firstReplyAt,
      nextAt: closed.includes(stage) ? null : nextAt === undefined ? fallback : next,
    } })
    if (!update.count) throw conflict
    await tx.leadEvent.create({ data: { leadId: id, actorId: ownerId, stage, note: text || null } })
    return { version: version + 1, stage }
  })
}
