import 'server-only'
import { requirePrisma } from '@/lib/prisma'
import { SITE_URL } from '@/lib/metadata'

export const emailAlerts = () => Boolean(process.env.LEAD_EMAIL_ENABLED === '1' &&
  process.env.RESEND_API_KEY && process.env.LEAD_ALERT_TO && process.env.LEAD_ALERT_FROM)

// Só notifica a caixa autorizada do corretor. O conteúdo não identifica o visitante.
export async function deliverAlerts() {
  if (!emailAlerts()) return
  const db = requirePrisma()
  const since = new Date(Date.now() - 23 * 3600_000)
  const pending = await db.leadAlert.findMany({
    where: { sentAt: null, dueAt: { lte: new Date() }, attempts: { lt: 5 },
      lead: { test: false, stage: 'novo', OR: [
        { privateIntake: false, createdAt: { gt: since } }, { handoffAt: { gt: since } },
      ] } },
    orderBy: { dueAt: 'asc' }, take: 3,
  })
  for (const job of pending) {
    const { count } = await db.leadAlert.updateMany({
      where: { leadId: job.leadId, attempts: job.attempts, sentAt: null },
      data: { attempts: { increment: 1 }, dueAt: new Date(Date.now() + 60_000 * 3 ** job.attempts) },
    })
    if (!count) continue
    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST', cache: 'no-store', signal: AbortSignal.timeout(5000),
      headers: { Authorization: 'Bearer ' + process.env.RESEND_API_KEY, 'Content-Type': 'application/json',
        'Idempotency-Key': 'lead-notice/' + job.leadId, 'User-Agent': 'mb-atendimento/1.0' },
      body: JSON.stringify({ from: process.env.LEAD_ALERT_FROM, to: [process.env.LEAD_ALERT_TO],
        subject: 'Novo pedido de contato no site', text: 'Abra sua fila de atendimento em ' + SITE_URL + '/gestao' }),
    }).catch(() => null)
    if (response?.ok) await db.leadAlert.update({ where: { leadId: job.leadId }, data: { sentAt: new Date() } })
  }
}

export async function notifySafely() {
  try { await deliverAlerts() } catch { console.error('[atendimento] aviso pendente') }
}
