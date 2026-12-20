import { after } from 'next/server'
import { emailAlerts, notifySafely } from '@/server/leads/notify'
import { body, failure, json } from '@/server/leads/http'
import { requireSession } from '@/server/leads/session'
import { updateLead } from '@/server/leads/queue'

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const actor = await requireSession()
    const data = await body(req)
    const result = await updateLead(actor, (await params).id, data)
    if (data.action === 'repassar' && emailAlerts()) after(notifySafely)
    return json(result)
  } catch (error) { return failure(error) }
}
