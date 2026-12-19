import { privatePreview, readPreview } from '@/server/divulgacao/carteira'
import { authorize, simulate } from '@/server/divulgacao/operacoes'
import { body, failure, json, limit } from '@/server/leads/http'

export async function GET() {
  try {
    const actor = await authorize()
    return json(privatePreview(await readPreview(actor.role)))
  } catch (error) { return failure(error) }
}

export async function POST(req: Request) {
  try {
    const actor = await authorize()
    limit(req, 'divulgacao', 200, actor.id)
    await simulate(actor, await body(req))
    return json({ ok: true })
  } catch (error) { return failure(error) }
}
