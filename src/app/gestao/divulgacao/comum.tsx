import { channels, portals, type Channel, type Condition, type Listing, type Portal } from '@/lib/divulgacao'
import { cn } from '@/lib/utils'

export const endpoint = '/api/gestao/divulgacao'
export const campo = 'block min-h-11 w-full min-w-0 rounded-lg border border-slate-300 bg-white px-3 py-2 text-base font-normal text-slate-900 sm:text-sm'
export const rotulo = 'block min-w-0 space-y-1 font-semibold text-azul-escuro'
export const painel = 'min-w-0 rounded-xl border border-cinza-200 bg-white p-4 sm:p-6'
export const titulo = 'text-lg font-bold text-azul-escuro'
export const destinos = Object.keys(channels) as Channel[]
export const estados: Record<Condition, string> = {
  revisar: 'Para revisar', aprovado: 'Aprovado', bloqueado: 'Com bloqueio',
  expirado: 'Vencido', pausado: 'Pausado', indisponivel: 'Indisponível',
}

export function portal(channel: Channel): channel is Portal {
  return portals.some(name => name === channel)
}

export function horario(iso: string) {
  return new Date(iso).toLocaleString('pt-BR', {
    timeZone: 'America/Campo_Grande', dateStyle: 'short', timeStyle: 'short',
  })
}

export function Estado({ item }: { item: Listing }) {
  return (
    <span className={cn('rounded-md px-2 py-1 text-xs font-semibold',
      item.state === 'bloqueado' || item.state === 'expirado' ? 'bg-red-50 text-vermelho' :
        item.reminder || item.state === 'revisar' ? 'bg-amber-100 text-amber-900' :
          item.state === 'aprovado' ? 'bg-emerald-50 text-verde' : 'bg-slate-100 text-slate-700')}>
      {item.reminder ? 'Vence em breve' : estados[item.state]}
    </span>
  )
}

export function identidade({ id, version, revision }: Listing) {
  return { id, version, revision }
}

export type Salvar = (body: object, success: string) => Promise<void>

export function falha(error: unknown) {
  return error instanceof Error && !(error instanceof TypeError)
    ? error.message
    : 'Falha na conexão. Verifique a internet e tente novamente.'
}

export async function solicitar(url: string, body?: object) {
  const response = await fetch(url, {
    method: body ? 'POST' : 'GET',
    cache: 'no-store',
    headers: body ? { 'Content-Type': 'application/json' } : undefined,
    body: body && JSON.stringify(body),
  })
  if (response.status === 401) {
    window.location.replace('/gestao')
    throw new Error('A sessão expirou. Entre novamente.')
  }
  if (!response.ok) {
    const payload = await response.json().catch(() => null)
    throw new Error(payload?.error || 'Não foi possível concluir a operação. Tente novamente.')
  }
  return response
}
