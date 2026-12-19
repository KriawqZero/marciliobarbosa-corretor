import { redirect } from 'next/navigation'
import { session } from '@/server/leads/session'
import { Central } from './central'

export const metadata = { title: 'Divulgação privada', robots: { index: false, follow: false, googleBot: { index: false, follow: false } }, referrer: 'no-referrer' }

export default async function Page() {
  if (process.env.PROMOTION_DISABLED === '1' || !(await session())) redirect('/gestao')
  return <Central />
}
