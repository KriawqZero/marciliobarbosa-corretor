import { after } from 'next/server'
import { body, failure, json } from '@/server/leads/http'
import { requireSession } from '@/server/leads/session'
import { queue, setIntake } from '@/server/leads/queue'
import { emailAlerts, notifySafely } from '@/server/leads/notify'

export async function GET(req: Request) {
  try {
    const actor = await requireSession()
    const result = await queue(actor.role, new URL(req.url).searchParams)
    if (emailAlerts() && actor.role === 'corretor') after(notifySafely)
    return json(result)
  } catch (error) { return failure(error) }
}

export async function PUT(req: Request) {
  try {
    const actor = await requireSession(true)
    return json(await setIntake(actor.id, (await body(req)).enabled))
  } catch (error) { return failure(error) }
}
