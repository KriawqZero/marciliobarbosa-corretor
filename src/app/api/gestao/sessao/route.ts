import { body, failure, json, limit, localHost } from '@/server/leads/http'
import { duration, sessionName, signIn, signOut } from '@/server/leads/session'

export async function POST(req: Request) {
  try {
    const data = await body(req)
    const logout = data.action === 'sair'
    if (!logout) {
      limit(req, 'login', 18)
      limit(req, 'login-conta', 10, String(data.email ?? '').trim().toLowerCase())
    }
    const token = logout ? '' : await signIn(data)
    await signOut()
    const response = json({ ok: true })
    response.cookies.set(sessionName, token, {
      httpOnly: true, secure: !localHost(req), sameSite: 'lax', path: '/', maxAge: logout ? 0 : duration,
    })
    return response
  } catch (error) { return failure(error) }
}
