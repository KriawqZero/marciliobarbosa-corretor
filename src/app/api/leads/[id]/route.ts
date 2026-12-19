import { body, failure, json } from '@/server/leads/http'
import { requireSession } from '@/server/leads/session'
import { updateLead } from '@/server/leads/queue'

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const actor = await requireSession(true)
    return json(await updateLead(actor.id, (await params).id, await body(req)))
  } catch (error) { return failure(error) }
}
