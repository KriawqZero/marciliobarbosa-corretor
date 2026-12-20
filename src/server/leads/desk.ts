import 'server-only'
import { requirePrisma } from '@/lib/prisma'
import { RequestError } from './http'

export type Actor = { id: string; role: string }
export const released = { OR: [{ privateIntake: false }, { handoffAt: { not: null } }] }
export const pending = { privateIntake: true, handoffAt: null }
export const forbidden = () => new RequestError('Este atendimento não está na sua fila.', 403)

export async function desk(role: string) {
  if (role === 'operacao') return 'metricas'
  if (role === 'atendimento') return 'triagem'
  if (role !== 'corretor') throw forbidden()
  const front = await requirePrisma().leadAccess.findUnique({ where: { role: 'atendimento' }, select: { id: true } })
  return front ? 'destino' : 'legado'
}
