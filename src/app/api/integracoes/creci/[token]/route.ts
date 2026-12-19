import { deliverCreci } from '@/server/divulgacao/entrega-creci'

export const dynamic = 'force-dynamic'

export async function GET(_request: Request, { params }: { params: Promise<{ token: string }> }) {
  return deliverCreci((await params).token)
}
