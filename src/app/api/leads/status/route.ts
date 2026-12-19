import { accepting } from '@/server/leads/intake'
import { json } from '@/server/leads/http'
import { session } from '@/server/leads/session'

export async function GET(req: Request) {
  try {
    if (new URL(req.url).searchParams.get('teste') === '1') {
      return json({ enabled: (await session())?.role === 'corretor', test: true })
    }
    return json({ enabled: await accepting() })
  } catch {
    return json({ enabled: false }, 503)
  }
}
