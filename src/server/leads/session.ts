import 'server-only'
import { createHash, randomBytes } from 'node:crypto'
import { cookies } from 'next/headers'
import { compare, hash } from 'bcrypt'
import { requirePrisma } from '@/lib/prisma'
import { RequestError, isEmail } from './http'

export const sessionName = 'mb_atendimento'
export const duration = 12 * 3600
const digest = (value: string) => createHash('sha256').update(value).digest('hex')

export async function session() {
  const token = (await cookies()).get(sessionName)?.value
  if (!token) return null
  const row = await requirePrisma().leadSession.findUnique({
    where: { digest: digest(token) },
    select: { expiresAt: true, access: { select: { id: true, role: true, userId: true, disabled: true } } },
  })
  if (!row || row.expiresAt <= new Date() || row.access.disabled || !row.access.userId) return null
  return { id: row.access.id, role: row.access.role }
}

export async function requireSession(brokerOnly = false) {
  const actor = await session()
  if (!actor) throw new RequestError('Entre novamente para continuar.', 401)
  if (brokerOnly && actor.role !== 'corretor') throw new RequestError('Acesso exclusivo do corretor.', 403)
  return actor
}

export async function signOut() {
  const token = (await cookies()).get(sessionName)?.value
  if (token) await requirePrisma().leadSession.deleteMany({ where: { digest: digest(token) } })
}

export async function signIn(data: Record<string, unknown>) {
  const db = requirePrisma()
  const email = String(data.email || '').trim().toLowerCase()
  const password = data.password
  if (!isEmail(email) || typeof password !== 'string' || !password || Buffer.byteLength(password) > 72) {
    throw new RequestError('Confira o e-mail e a senha. O limite da senha é de 72 bytes.')
  }
  const token = randomBytes(32).toString('base64url')
  const sessionData = { digest: digest(token), expiresAt: new Date(Date.now() + duration * 1000) }
  await db.leadSession.deleteMany({ where: { expiresAt: { lt: new Date() } } })
  if (data.action === 'ativar') {
    if (password.length < 12) throw new RequestError('Escolha uma senha com pelo menos 12 caracteres.')
    const inviteHash = digest(String(data.token ?? ''))
    const expired = new RequestError('Convite inválido, utilizado ou expirado.', 403)
    const pending = { inviteHash, inviteUntil: { gt: new Date() }, userId: null, disabled: false }
    const access = await db.leadAccess.findFirst({ where: pending, select: { id: true } })
    if (!access) throw expired
    const passwordHash = await hash(password, 12)
    await db.$transaction(async tx => {
      const user = await tx.user.create({ data: { email, passwordHash }, select: { id: true } })
      const { count } = await tx.leadAccess.updateMany({
        where: { ...pending, id: access.id, inviteUntil: { gt: new Date() } },
        data: { userId: user.id, inviteHash: null, inviteUntil: null },
      })
      if (count !== 1) throw expired
      await tx.leadSession.create({ data: { ...sessionData, accessId: access.id } })
    }).catch(error => {
      if (error?.code === 'P2002') throw new RequestError('Use um e-mail que ainda não esteja cadastrado.', 409)
      throw error
    })
  } else if (data.action === 'entrar') {
    const user = await db.user.findUnique({ where: { email }, select: {
      passwordHash: true, leadAccess: { select: { id: true, disabled: true } },
    } })
    const valid = await compare(password, user?.passwordHash ?? '$2b$12$' + 'a'.repeat(53))
    if (!valid || !user?.leadAccess || user.leadAccess.disabled) {
      throw new RequestError('E-mail ou senha inválidos.', 401)
    }
    await db.leadSession.create({ data: { ...sessionData, accessId: user.leadAccess.id } })
  } else {
    throw new RequestError('Ação inválida.')
  }
  return token
}
