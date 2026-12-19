import type { Metadata } from 'next'
import { session } from '@/server/leads/session'
import { Fila } from './fila'
import { Login } from './login'

export const metadata: Metadata = {
  title: 'Atendimento privado',
  robots: { index: false, follow: false, googleBot: { index: false, follow: false } },
  referrer: 'no-referrer',
}

export default async function Gestao() {
  const actor = await session()
  return actor ? <Fila divulgacao={process.env.PROMOTION_DISABLED !== '1'} /> : <Login />
}
