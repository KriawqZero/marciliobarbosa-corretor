'use client'

import Link from 'next/link'
import { useCallback, useEffect, useRef, useState } from 'react'
import { portals, type Listing, type Preview } from '@/lib/divulgacao'
import { formatPrice } from '@/lib/format'
import { cn } from '@/lib/utils'
import { botao } from '../pedido'
import { campo, endpoint, Estado, estados, falha, painel, solicitar, titulo } from './comum'
import { Ficha } from './ficha'
import { Pendencias, tarefas } from './pendencias'
import { mudancas, Portais } from './portais'

function busca(value: string) {
  return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim()
}

export function Central() {
  const [data, setData] = useState<Preview | null>(null)
  const [aba, setAba] = useState('Carteira')
  const [consulta, setConsulta] = useState('')
  const [estado, setEstado] = useState('')
  const [id, setId] = useState('')
  const [ocupado, setOcupado] = useState(false)
  const [erro, setErro] = useState('')
  const [aviso, setAviso] = useState<{ mensagem: string, falhou?: boolean }>()
  const leitura = useRef(0)
  const gravando = useRef(false)
  const topo = useRef<HTMLElement>(null)
  const detalhe = useRef<HTMLDivElement>(null)
  const lista = useRef<HTMLDivElement>(null)

  const atualizar = useCallback(async () => {
    const token = ++leitura.current
    try {
      const response = await solicitar(endpoint)
      const result: Preview = await response.json()
      if (leitura.current !== token) return
      setData(result)
      setErro('')
    } catch (cause) {
      if (leitura.current === token) setErro(falha(cause))
    }
  }, [])

  const cancelarLeitura = useCallback(() => { leitura.current++ }, [])

  useEffect(() => {
    const reler = () => { if (!document.hidden && !gravando.current) void atualizar() }
    const inicio = window.setTimeout(reler, 0)
    const intervalo = window.setInterval(reler, 60_000)
    document.addEventListener('visibilitychange', reler)
    return () => {
      cancelarLeitura()
      window.clearTimeout(inicio)
      window.clearInterval(intervalo)
      document.removeEventListener('visibilitychange', reler)
    }
  }, [atualizar, cancelarLeitura])

  function navegar(destino: string, item?: Listing) {
    setAba(destino)
    setId(item?.id ?? '')
    setAviso(undefined)
    window.requestAnimationFrame(() => {
      const alvo = item ? detalhe.current : topo.current
      alvo?.focus({ preventScroll: true })
      alvo?.scrollIntoView({ block: 'start' })
    })
  }

  function conferir(item: Listing) {
    setConsulta('')
    setEstado('')
    navegar('Carteira', item)
  }

  async function salvar(body: object, success: string) {
    if (gravando.current) return
    gravando.current = true
    cancelarLeitura()
    setOcupado(true)
    setAviso(undefined)
    try {
      await solicitar(endpoint, body)
      setAviso({ mensagem: success })
    } catch (cause) {
      setAviso({ mensagem: falha(cause), falhou: true })
    } finally {
      await atualizar()
      gravando.current = false
      setOcupado(false)
      topo.current?.scrollIntoView({ block: 'start' })
    }
  }

  async function sair() {
    setOcupado(true)
    try {
      await solicitar('/api/gestao/sessao', { action: 'sair' })
      window.location.replace('/gestao')
    } catch (cause) {
      setAviso({ mensagem: falha(cause), falhou: true })
      setOcupado(false)
    }
  }

  const itens = data?.items ?? []
  const atual = itens.find(item => item.id === id)
  const visiveis = itens.filter(item =>
    (!estado || (estado === 'reminder' ? item.reminder : item.state === estado)) &&
    busca([item.code, item.title, item.city, item.neighborhood, item.type].join(' ')).includes(busca(consulta)))
  const pendencias = data ? tarefas(data) : []
  const retiradas = pendencias.filter(t => t.action === 'retirar').length
  const alteracoes = data ? portals.reduce((sum, canal) => sum + mudancas(data.feeds[canal]), 0) : 0
  const revisar = itens.filter(item => item.state === 'revisar').length
  const prazos = itens.filter(item => item.reminder).length
  const corretor = data?.role === 'corretor'

  const abas = [
    { nome: 'Carteira', total: itens.length, nota: `${revisar} para revisar` },
    { nome: 'Pendências', total: pendencias.length, nota: `${retiradas} ${retiradas === 1 ? 'baixa' : 'baixas'}` },
    { nome: 'Portais', total: portals.length, nota: `${alteracoes} ${alteracoes === 1 ? 'alteração' : 'alterações'}` },
  ]

  return (
    <section className="min-h-screen bg-slate-50 py-6 sm:py-10">
      <div className="mx-auto max-w-6xl space-y-5 px-4 sm:px-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-xs font-semibold uppercase tracking-widest text-azul-medio">
              {data ? corretor ? 'Corretor' : 'Operação' : 'Área privada'}
            </p>
            <h1 className="mt-1 text-3xl font-bold text-azul-escuro sm:text-4xl">Divulgação</h1>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Link className={cn(botao, 'inline-flex items-center')} href="/gestao">Atendimentos</Link>
            <button className={botao} disabled={ocupado} onClick={() => void atualizar()}>Atualizar</button>
            <button className={botao} disabled={ocupado} onClick={sair}>Sair</button>
          </div>
        </div>
        <div className="rounded-xl border border-dourado/40 bg-dourado-claro/50 px-4 py-3 text-sm text-azul-escuro">
          <strong className="mr-2">Gestão privada</strong>
          A liberação real atualiza as seleções do site e o XML do CRECI. As simulações não criam nem removem posts no Facebook.
        </div>
        {erro && <p role="alert" className="text-sm text-vermelho">{erro} Atualize antes de continuar.</p>}
        {!data && !erro && <p role="status">Carregando carteira…</p>}
        {data && (
          <fieldset className="min-w-0 space-y-4" disabled={ocupado || !!erro} aria-busy={ocupado}>
            <nav ref={topo} tabIndex={-1} aria-label="Divulgação" className="scroll-mt-20 focus:outline-none">
              <div className="grid grid-cols-3 gap-1.5 sm:gap-3">
                {abas.map(({ nome, total, nota }) => (
                  <button key={nome} aria-pressed={aba === nome} onClick={() => navegar(nome)}
                    className={cn('min-w-0 cursor-pointer rounded-xl border px-2 py-3 text-left hover:shadow-sm sm:px-4',
                      aba === nome ? 'border-azul-escuro bg-azul-escuro text-white'
                        : nome === 'Pendências' && retiradas ? 'border-red-200 bg-red-50 text-vermelho'
                          : 'border-cinza-200 bg-white text-azul-escuro')}>
                    <span className="block text-xl font-bold tabular-nums sm:text-2xl">{total}</span>
                    <span className="block text-xs font-semibold sm:text-sm">{nome}</span>
                    <span className="mt-1 block text-xs">{nota}</span>
                  </button>
                ))}
              </div>
              {aviso && (
                <p role={aviso.falhou ? 'alert' : 'status'} className={cn('mt-3 rounded-lg border p-3 text-sm font-semibold',
                  aviso.falhou ? 'border-red-200 bg-red-50 text-vermelho' : 'border-emerald-200 bg-emerald-50 text-verde')}>
                  {aviso.mensagem}
                </p>
              )}
            </nav>
            {aba === 'Carteira' && (
              <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
                <div className={cn('min-w-0 space-y-3 lg:sticky lg:top-20', !!atual && 'hidden lg:block')}>
                  <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-1">
                    <input type="search" className={campo} placeholder="Código, título, bairro ou cidade" aria-label="Buscar imóvel"
                      value={consulta} onChange={event => {
                        setConsulta(event.target.value)
                        setId('')
                        if (lista.current) lista.current.scrollTop = 0
                      }} />
                    <select className={campo} value={estado} aria-label="Filtrar situação" onChange={event => {
                      setEstado(event.target.value)
                      setId('')
                      if (lista.current) lista.current.scrollTop = 0
                    }}>
                      <option value="">Todas as situações ({itens.length})</option>
                      {Object.entries(estados).map(([value, label]) => (
                        <option key={value} value={value}>{label} ({itens.filter(item => item.state === value).length})</option>
                      ))}
                      <option value="reminder">Vence em breve ({prazos})</option>
                    </select>
                  </div>
                  <p aria-live="polite" className="text-xs text-slate-600">Exibindo {visiveis.length} de {itens.length} · Horários de MS</p>
                  <div ref={lista} className="divide-y divide-cinza-200 overflow-auto rounded-xl border border-cinza-200 bg-white lg:max-h-[calc(100dvh-16rem)]">
                    {!visiveis.length && <p className="p-5 text-sm text-slate-600">Nenhum imóvel encontrado.</p>}
                    {visiveis.map(item => (
                      <button key={item.id} aria-pressed={item === atual} onClick={() => navegar('Carteira', item)}
                        className={cn('block w-full cursor-pointer border-l-4 p-4 text-left text-sm hover:bg-slate-50',
                          item === atual ? 'border-l-dourado bg-amber-50/60' : 'border-l-transparent')}>
                        <span className="flex flex-wrap items-center justify-between gap-2 text-xs font-semibold text-azul-medio">
                          {item.code}<Estado item={item} />
                        </span>
                        <span className="mt-1 line-clamp-2 break-words font-semibold text-azul-escuro">{item.title}</span>
                        <span className="mt-1 block text-slate-600">{item.city} · {formatPrice(item.price)}</span>
                      </button>
                    ))}
                  </div>
                </div>
                <div ref={detalhe} tabIndex={-1} className="min-w-0 scroll-mt-20 focus:outline-none">
                  {atual ? (
                    <>
                      <button className={cn(botao, 'mb-3 lg:hidden')} onClick={() => navegar('Carteira')}>← Voltar à carteira</button>
                      <Ficha key={atual.id} item={atual} corretor={corretor} salvar={salvar} />
                    </>
                  ) : (
                    <div className={cn(painel, 'hidden space-y-3 text-sm text-slate-600 lg:block')}>
                      <h2 className={titulo}>Revisão por imóvel</h2>
                      <p>Escolha uma ficha para conferir os dados, as fotos e as condições comerciais. Veja as legendas, os links por canal e as artes em Materiais.</p>
                      <p>{corretor
                        ? 'Para registrar a aprovação, confira a autorização escrita e indique os canais e o prazo.'
                        : 'O corretor é responsável pela aprovação e pela validade da autorização.'}</p>
                      {(prazos > 0 || retiradas > 0) && (
                        <button className={botao} onClick={() => navegar('Pendências')}>Conferir prazos e baixas</button>
                      )}
                    </div>
                  )}
                </div>
              </div>
            )}
            {aba === 'Pendências' && <Pendencias queue={pendencias} items={itens} corretor={corretor} abrir={conferir} salvar={salvar} />}
            {aba === 'Portais' && <Portais feeds={data.feeds} salvar={salvar} />}
          </fieldset>
        )}
      </div>
    </section>
  )
}
