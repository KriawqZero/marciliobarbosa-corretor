'use client'

import Link from 'next/link'
import { useCallback, useEffect, useRef, useState } from 'react'
import { cn } from '@/lib/utils'
import { botao, destaque, Detalhes, Prazo, type Pedido } from './pedido'

const filtros = {
  abertos: 'Em aberto',
  novos: 'Novos',
  atrasados: 'Atrasados',
  encerrados: 'Concluídos',
  todos: 'Todos',
}

type FiltroPrincipal = keyof typeof filtros
type Filtro = FiltroPrincipal | 'testes'

type Resumo = {
  role: 'corretor' | 'operacao' | 'atendimento'
  desk: 'triagem' | 'destino' | 'legado' | 'metricas'
  enabled: boolean
  emailAlerts: boolean
  counts: Record<Exclude<FiltroPrincipal, 'todos'> | 'total', number> & { testes?: number }
  bySource: Record<string, number>
  page: number
  pages: number
  items: Pedido[]
}

const endpoint = '/api/gestao/fila'

async function request(path: string, method = 'GET', body?: object) {
  const response = await fetch(path, {
    method,
    cache: 'no-store',
    headers: { 'Content-Type': 'application/json' },
    body: body && JSON.stringify(body),
  })
  if (response.status === 401) {
    window.location.replace('/gestao')
    throw new Error('A sessão expirou. Entre novamente.')
  }
  const result = await response.json().catch(() => null)
  if (!response.ok || (!result && method === 'GET')) {
    throw new Error(result?.error || 'Não foi possível concluir a operação. Tente novamente.')
  }
  return result
}

function mensagem(error: unknown) {
  return error instanceof Error && !(error instanceof TypeError)
    ? error.message
    : 'Falha na conexão. Verifique a internet e tente novamente.'
}

export function Fila({ divulgacao }: { divulgacao: boolean }) {
  const [data, setData] = useState<Resumo | null>(null)
  const [filter, setFilter] = useState<Filtro>('abertos')
  const [page, setPage] = useState(1)
  const [now, setNow] = useState(0)
  const [selected, setSelected] = useState<Pedido | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [loadError, setLoadError] = useState('')
  const [newRequest, setNewRequest] = useState(false)
  const previousCount = useRef<number | null>(null)
  const requestId = useRef(0)
  const cancelRead = useCallback(() => { requestId.current++ }, [])
  const nav = useRef<HTMLElement>(null)
  const detail = useRef<HTMLDivElement>(null)

  // O item aberto é uma cópia da versão lida. Atualizar a lista não remonta
  // seu formulário e o PATCH sempre carrega a versão que originou a edição.
  const refresh = useCallback(async () => {
    const id = ++requestId.current
    try {
      const result: Resumo = await request(`${endpoint}?page=${page}&filter=${filter}`)
      if (id !== requestId.current) return
      if (page > Math.max(1, result.pages)) {
        setPage(Math.max(1, result.pages))
        return
      }
      if (previousCount.current !== null && result.counts.novos > previousCount.current) {
        setNewRequest(true)
      }
      previousCount.current = result.counts.novos
      if (!result.counts.novos) setNewRequest(false)
      setData(result)
      setNow(Date.now())
      setLoadError('')
      if (result.desk === 'metricas') setSelected(null)
      else setSelected(previous => previous && result.items.some(item => item.id === previous.id) ? previous : null)
    } catch (cause) {
      if (id === requestId.current) setLoadError(mensagem(cause))
    }
  }, [page, filter])

  useEffect(() => {
    const poll = () => {
      if (!document.hidden) void refresh()
    }
    const initial = window.setTimeout(poll, 0)
    const timer = window.setInterval(poll, 30000)
    document.addEventListener('visibilitychange', poll)
    return () => {
      cancelRead()
      window.clearTimeout(initial)
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', poll)
    }
  }, [refresh, cancelRead])

  function select(item: Pedido | null) {
    setSelected(item)
    setError('')
    setNotice('')
    window.requestAnimationFrame(() => {
      const target = item ? detail.current : nav.current
      target?.focus({ preventScroll: true })
      target?.scrollIntoView({ block: 'start' })
    })
  }

  function navigate(nextFilter: Filtro, nextPage: number) {
    setNewRequest(false)
    if (filter !== nextFilter || page !== nextPage) {
      setData(null)
      setFilter(nextFilter)
      setPage(nextPage)
    }
    select(null)
  }

  async function change(path: string, method: string, body: object, success: string) {
    setBusy(true)
    cancelRead()
    setError('')
    setNotice('')
    try {
      await request(path, method, body)
      if (method === 'PATCH') select(null)
      setNotice(success)
      await refresh()
    } catch (cause) {
      setError(mensagem(cause))
      await refresh()
      if (method === 'PATCH') detail.current?.scrollIntoView({ block: 'start' })
    } finally {
      setBusy(false)
    }
  }

  async function sair() {
    setBusy(true)
    try {
      await request('/api/gestao/sessao', 'POST', { action: 'sair' })
      window.location.replace('/gestao')
    } catch (cause) {
      setError(mensagem(cause))
      setBusy(false)
    }
  }

  const corretor = data?.role === 'corretor'
  const triagem = data?.desk === 'triagem'
  const controlaEntrada = triagem || (corretor && data?.desk === 'legado')
  const podeAtender = !!data && data.desk !== 'metricas' && data.role !== 'operacao'
  const current = data?.items.find(item => item.id === selected?.id)

  return (
    <section className="min-h-screen bg-slate-50 py-6 sm:py-10">
      <div className="mx-auto max-w-6xl space-y-5 px-4 sm:px-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-xs font-semibold uppercase tracking-widest text-azul-medio">
              {data ? triagem ? 'Triagem' : corretor ? 'Corretor' : 'Operação' : 'Área privada'}
            </p>
            <h1 className="mt-1 text-3xl font-bold text-azul-escuro sm:text-4xl">Atendimentos</h1>
          </div>
          <div className="flex flex-wrap gap-2">
            {divulgacao && (corretor || data?.role === 'operacao') &&
              <Link className={cn(botao, 'inline-flex items-center')} href="/gestao/divulgacao">Divulgação</Link>}
            <button className={botao} disabled={busy} onClick={() => refresh()}>Atualizar</button>
            <button className={botao} disabled={busy} onClick={sair}>Sair</button>
          </div>
        </div>
        {loadError && <p role="alert" className="text-sm text-vermelho">{loadError} A fila pode estar desatualizada.</p>}
        {newRequest && (
          <div role="status" className="fixed inset-x-4 bottom-5 z-50 mx-auto flex max-w-sm items-center justify-between rounded-xl bg-azul-escuro px-4 py-1 text-sm text-white shadow-lg">
            <strong>Chegou um novo pedido.</strong>
            <button className="min-h-11 cursor-pointer px-2 underline" onClick={() => setNewRequest(false)}>Dispensar</button>
          </div>
        )}
        {!data && !loadError && <p role="status">Carregando atendimentos…</p>}

        {data && (
          <>
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-cinza-200 bg-white p-4">
              <div className="basis-72 grow">
                <p className={cn('text-sm font-semibold', data.enabled ? 'text-verde' : 'text-azul-escuro')}>
                  {data.enabled ? 'Formulários abertos' : 'Formulários pausados'}
                </p>
                <p className="mt-1 text-sm text-slate-600">
                  {triagem ? 'Os pedidos do site chegam primeiro a você. Assuma o atendimento e registre a resposta antes de repassar ao corretor.'
                    : data.desk === 'destino' ? 'A equipe faz a triagem. Os novos contatos aparecem aqui quando ela repassa o atendimento.'
                    : corretor ? data.emailAlerts ? 'Avisos por e-mail configurados. Confira também esta fila.' : 'Sem alertas por e-mail. Confira a fila para acompanhar os pedidos.'
                    : 'Seu acesso mostra somente números consolidados, sem dados dos clientes.'}
                </p>
                {triagem && (
                  <p className="mt-2 text-sm text-slate-600">
                    Assuma as conversas do Messenger na{' '}
                    <a href="https://www.facebook.com/profile.php?id=61597945374188" target="_blank" rel="noreferrer"
                      className="font-semibold text-azul-medio underline underline-offset-4">Página do Facebook</a>.
                    {' '}Registrar o atendimento aqui não envia mensagens.
                  </p>
                )}
              </div>
              {(controlaEntrada || (corretor && !data.enabled)) && (
                <div className="flex flex-wrap items-center gap-2">
                  {corretor && !data.enabled && <Link href="/contato?teste=1" target="_blank" rel="noreferrer" className={cn(botao, 'inline-flex items-center')}>Testar formulário</Link>}
                  {controlaEntrada && <button
                    className={data.enabled ? botao : destaque} disabled={busy}
                    onClick={() => {
                      const confirmar = data.enabled
                        ? 'Pausar novos pedidos no site? Os pedidos já recebidos serão mantidos.'
                        : 'Ao abrir os formulários, você se responsabiliza por conferir esta fila e responder aos interessados. Abrir agora?'
                      if (window.confirm(confirmar)) {
                        void change(endpoint, 'PUT', { enabled: !data.enabled }, data.enabled ? 'Captação pausada.' : 'Formulários abertos.')
                      }
                    }}
                  >
                    {data.enabled ? 'Pausar captação' : 'Abrir formulários'}
                  </button>}
                </div>
              )}
            </div>

            <nav ref={nav} tabIndex={-1} className="scroll-mt-20 focus:outline-none" aria-label="Etapas dos pedidos">
              <div className="grid grid-cols-3 gap-1.5 min-[540px]:grid-cols-5 sm:gap-3">
                {Object.entries(filtros).map(([key, label]) => {
                  const number = data.counts[key === 'todos' ? 'total' : key as Exclude<FiltroPrincipal, 'todos'>]
                  const active = podeAtender && filter === key
                  const atrasado = key === 'atrasados' && number > 0
                  const style = cn('rounded-xl border px-2 py-3 text-left sm:px-4',
                    active ? 'border-azul-escuro bg-azul-escuro text-white' :
                      atrasado ? 'border-red-200 bg-red-50 text-vermelho' : 'border-cinza-200 bg-white text-azul-escuro')
                  const content = (
                    <>
                      <span className="block text-xl font-bold tabular-nums sm:text-2xl">{number}</span>
                      <span className="text-xs font-medium sm:text-sm">{label}</span>
                    </>
                  )
                  return podeAtender ? (
                    <button key={key} className={cn(style, 'cursor-pointer hover:shadow-sm')} disabled={busy}
                      aria-pressed={active} onClick={() => navigate(key as Filtro, 1)}>
                      {content}
                    </button>
                  ) : <div className={style} key={key}>{content}</div>
                })}
              </div>
              {corretor && !!data.counts.testes && (
                <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-600">
                  <button type="button" className={filter === 'testes' ? destaque : botao}
                    aria-pressed={filter === 'testes'} disabled={busy} onClick={() => navigate('testes', 1)}>
                    Ver testes ({data.counts.testes})
                  </button>
                  <span>Os testes ficam fora dos totais e alertas.</span>
                </div>
              )}
              <p role="status" className="mt-3 text-sm font-semibold text-verde">{notice}</p>
              <p aria-live="polite" className="mt-2 text-xs text-slate-600">
                {data.counts.novos > 0 && <strong className="mr-2 text-azul-medio">{data.counts.novos} {data.counts.novos === 1 ? 'novo pedido' : 'novos pedidos'} na fila.</strong>}
                Atualização automática a cada 30 segundos. Horários de MS.
              </p>
            </nav>
            {error && !selected && <p role="alert" className="text-sm text-vermelho">{error}</p>}

            {podeAtender && (
              <div className="grid items-start gap-5 md:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
                <div className={cn('min-w-0', selected && 'hidden md:block')}>
                  <div className="divide-y divide-cinza-200 overflow-hidden rounded-xl border border-cinza-200 bg-white">
                    {data.items.length === 0 && <p className="p-6 text-sm text-slate-600">Nenhum pedido neste filtro.</p>}
                    {data.items.map(item => (
                      <button key={item.id} disabled={busy} onClick={() => select(item)}
                        aria-pressed={item.id === selected?.id}
                        className={cn('block w-full cursor-pointer border-l-4 p-4 text-left transition-colors hover:bg-slate-50',
                          item.id === selected?.id ? 'border-l-dourado bg-amber-50/60' : 'border-l-transparent')}>
                        <Prazo item={item} now={now} />
                        <span className="mt-1 block break-words font-semibold text-azul-escuro">{item.test && 'Teste · '}{item.name}</span>
                        {item.priority && <span className="mt-1 block text-xs font-medium text-azul-medio">
                          {item.priority}{item.qualification?.reference && ' · ' + item.qualification.reference}
                        </span>}
                        <span className="mt-1 line-clamp-2 break-words text-sm text-slate-600">{item.property?.title || item.message}</span>
                      </button>
                    ))}
                  </div>
                  {data.pages > 1 && (
                    <div className="my-3 flex items-center justify-between gap-2 text-sm">
                      <button className={botao} disabled={busy || page <= 1} onClick={() => navigate(filter, page - 1)}>Anterior</button>
                      <span>{data.page} de {data.pages}</span>
                      <button className={botao} disabled={busy || page >= data.pages} onClick={() => navigate(filter, page + 1)}>Próxima</button>
                    </div>
                  )}
                </div>
                <div className="min-w-0 scroll-mt-20 focus:outline-none" tabIndex={-1} ref={detail}>
                  {selected ? (
                    <>
                      <button className={cn(botao, 'mb-3 md:hidden')} disabled={busy} onClick={() => select(null)}>← Voltar à fila</button>
                      {error && <p role="alert" className="mb-3 text-sm text-vermelho">{error}</p>}
                      {current && selected.version !== current.version && (
                        <div className="mb-3 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm" role="alert">
                          Outra pessoa atualizou o pedido. Copie as notas antes de recarregar.
                          <button className={cn(botao, 'mt-2 block')} onClick={() => select(current)}>Recarregar pedido</button>
                        </div>
                      )}
                      <Detalhes key={`${selected.id}-${selected.version}`}
                        item={{ ...selected, property: current?.property ?? null }} now={now}
                        busy={busy || current?.version !== selected.version}
                        onHandoff={triagem ? note => change(`/api/leads/${selected.id}`, 'PATCH',
                          { action: 'repassar', version: selected.version, note }, 'Pedido repassado. O corretor já pode consultar o contato e o histórico.') : undefined}
                        onSave={body => change(`/api/leads/${selected.id}`, 'PATCH', { ...body, version: selected.version }, 'Atendimento salvo.')} />
                    </>
                  ) : (
                    <p className="hidden rounded-xl border border-dashed border-slate-300 p-10 text-center text-sm text-slate-600 md:block">
                      {data.items.length ? 'Selecione um pedido para conferir os detalhes e registrar o retorno.' : 'Os pedidos recebidos pelo site aparecerão aqui.'}
                    </p>
                  )}
                </div>
              </div>
            )}

            <section className="rounded-xl border border-cinza-200 bg-white p-4 sm:p-6">
              <h2 className="mb-3 text-lg font-bold text-azul-escuro">Origem dos pedidos</h2>
              {Object.keys(data.bySource).length ? (
                <dl className="grid gap-x-8 sm:grid-cols-2">
                  {Object.entries(data.bySource).sort((a, b) => b[1] - a[1]).map(([source, count]) => (
                    <div className="flex justify-between gap-2 border-t border-cinza-200 py-2 text-sm" key={source}>
                      <dt className="capitalize">{source.replaceAll('_', ' ')}</dt>
                      <dd className="font-semibold tabular-nums">{count}</dd>
                    </div>
                  ))}
                </dl>
              ) : <p className="text-sm text-slate-600">Nenhuma origem registrada.</p>}
            </section>
          </>
        )}
      </div>
    </section>
  )
}
