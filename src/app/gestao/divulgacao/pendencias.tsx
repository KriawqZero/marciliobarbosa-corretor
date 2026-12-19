import { useState } from 'react'
import { channels, type Channel, type Listing, type Preview } from '@/lib/divulgacao'
import { formatDateShort } from '@/lib/format'
import { cn } from '@/lib/utils'
import { botao } from '../pedido'
import { campo, horario, identidade, painel, portal, titulo, type Salvar } from './comum'

const acoes = {
  retirar: 'Retirar',
  validade: 'Rever validade',
  atualizar: 'Atualizar',
  incluir: 'Incluir',
}

type Tarefa = { action: 'validade', item: Listing } | {
  action: 'retirar' | 'atualizar' | 'incluir'
  channel: Channel
  externalUrl: string | null
  published: boolean
  item: Listing | Preview['removals'][number]
}

export function tarefas({ items, removals }: Preview) {
  const queue: Tarefa[] = removals.map(item => ({ ...item, action: 'retirar', item }))
  for (const item of items) {
    for (const { channel, action, externalUrl, published } of item.tasks) {
      if (portal(channel) || action === 'manter') continue
      queue.push({ channel, action, externalUrl, published, item })
    }
    if (item.reminder || item.state === 'expirado') queue.push({ action: 'validade', item })
  }
  const order = Object.keys(acoes)
  return queue.sort((a, b) => order.indexOf(a.action) - order.indexOf(b.action))
}

type Props = {
  queue: Tarefa[]
  items: Listing[]
  corretor: boolean
  abrir: (item: Listing) => void
  salvar: Salvar
}

function segundaDaSemana(iso: string) {
  // Calcula sobre o dia civil de MS, mesmo se o navegador estiver em outro fuso.
  const [dia, mes, ano] = formatDateShort(iso).split('/').map(Number)
  const data = new Date(Date.UTC(ano, mes - 1, dia))
  return data.setUTCDate(dia - (data.getUTCDay() + 6) % 7)
}

function Pauta({ items, abrir }: Pick<Props, 'items' | 'abrir'>) {
  const semana = segundaDaSemana(new Date().toISOString())
  const registros = ['incluir', 'atualizar'].map(action => `Simulação · ${channels.facebook} · ${action}`)
  const vistos = new Set(items.filter(item => item.history.some(event =>
    registros.includes(event.label) && segundaDaSemana(event.createdAt) === semana
  )).map(item => item.id))
  const sugestoes = items.filter(item => item.state === 'aprovado' && !item.approvedForRelease && item.siteVisible && !vistos.has(item.id) &&
    item.tasks.some(task => task.channel === 'facebook' && ['incluir', 'atualizar'].includes(task.action)))
    .sort((a, b) => (b.approvedAt ?? '').localeCompare(a.approvedAt ?? ''))
    .slice(0, Math.max(0, 3 - vistos.size))
  if (!sugestoes.length && !vistos.size) return null
  return (
    <section className={painel}>
      <h3 className={titulo}>Simulação da semana · Página do Facebook</h3>
      <p className="mt-1 text-slate-600">Até três imóveis de segunda a domingo (MS), sem agendamento. Imóveis já simulados na semana · {vistos.size}</p>
      {sugestoes.map(item => (
        <div key={item.id} className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-cinza-200 pt-3">
          <div className="min-w-0 grow basis-72">
            <p className="font-semibold text-azul-escuro">{item.code} · {item.title}</p>
            {item.expiresAt && <p className="text-xs text-slate-600">Aprovação até {horario(item.expiresAt)} (MS)</p>}
          </div>
          <button className={botao} onClick={() => abrir(item)}>Abrir ficha</button>
        </div>
      ))}
    </section>
  )
}

export function Pendencias({ queue, items, corretor, abrir, salvar }: Props) {
  const [filtro, setFiltro] = useState('')
  const visible = queue.filter(task => !filtro || task.action === filtro)

  function registrar(task: Tarefa) {
    if (task.action === 'validade') return
    const { item, channel, action, externalUrl } = task
    if (action === 'retirar' && (task.published || externalUrl)) {
      if (!corretor || !window.confirm(`Conferiu que o imóvel ${item.code} saiu da divulgação neste canal? O registro de baixa não altera publicações.`)) return
      const ficha = 'version' in item ? identidade(item) : { id: item.id, revision: item.revision }
      void salvar({ action: 'confirmarBaixa', ...ficha, channel, externalUrl, checked: true },
        `Baixa de ${item.code} registrada após conferência.`)
      return
    }
    const payload = 'version' in item
      ? { action: 'simular', ...identidade(item), channel, expected: action }
      : { action: 'baixa', id: item.id, channel }
    void salvar(payload, `Simulação registrada para ${item.code}. Nenhuma ação foi feita no canal.`)
  }

  return (
    <section className="space-y-4 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="max-w-2xl">
          <h2 className={titulo}>Validades e ações por canal</h2>
          <p className="mt-1 text-slate-600">As retiradas têm prioridade. A simulação só atualiza esta fila. Confira os anúncios existentes manualmente. As tarefas dos portais ficam na aba Portais.</p>
        </div>
        <select aria-label="Filtrar pendências" className={cn(campo, 'sm:max-w-60')} value={filtro} onChange={event => setFiltro(event.target.value)}>
          <option value="">Todas as ações ({queue.length})</option>
          {Object.entries(acoes).map(([value, label]) =>
            <option key={value} value={value}>{label} ({queue.filter(task => task.action === value).length})</option>
          )}
        </select>
      </div>
      {!filtro && <Pauta items={items} abrir={abrir} />}
      <div className="divide-y divide-cinza-200 rounded-xl border border-cinza-200 bg-white">
        {!visible.length && <p className={cn(painel, 'text-slate-600')}>Nenhuma pendência {filtro ? 'neste filtro' : 'nesta fila'}.</p>}
        {visible.map(task => {
          const { item, action } = task
          const current = 'version' in item ? item : null
          const real = task.action !== 'validade' && (task.published || (action === 'retirar' && !!task.externalUrl) ||
            (task.channel === 'facebook' && current?.approvedForRelease && current.selected.includes('facebook')))
          return (
            <article key={item.id + (task.action === 'validade' ? 'validade' : task.channel)}
              className="flex flex-wrap items-center justify-between gap-3 p-4">
              <div className="min-w-0 grow basis-80">
                <p className={cn('font-semibold', action === 'retirar' ? 'text-vermelho' : 'text-azul-medio')}>
                  {task.action === 'validade'
                    ? task.item.state === 'expirado' ? 'Autorização vencida' : 'Vence em breve'
                    : `${acoes[action]} · ${channels[task.channel]}`}
                </p>
                <p className="mt-1 text-slate-800">{item.code} · {current?.title ?? 'Imóvel excluído'}</p>
                {action === 'validade' && current?.expiresAt && <p>Validade até {horario(current.expiresAt)} (MS)</p>}
                {task.action !== 'validade' && task.externalUrl &&
                  <p className="mt-2 break-all text-xs text-slate-600">Referência guardada · {task.externalUrl}</p>}
                {real && <p className="mt-1 text-xs text-slate-700">{action === 'retirar'
                  ? 'O corretor deve conferir a retirada no canal antes de registrar a baixa.'
                  : 'O corretor pode registrar o link da publicação em Materiais.'}</p>}
              </div>
              <div className="flex flex-wrap gap-2">
                {current && <button className={botao} onClick={() => abrir(current)}>Abrir ficha</button>}
                {real && action === 'retirar' && corretor &&
                  <button className={botao} onClick={() => registrar(task)}>Confirmar baixa conferida</button>}
                {action !== 'validade' && !real && (
                  <button className={botao} onClick={() => registrar(task)}>
                    {action === 'retirar' ? 'Simular baixa' : action === 'incluir' ? 'Simular inclusão' : 'Simular atualização'}
                  </button>
                )}
              </div>
            </article>
          )
        })}
      </div>
    </section>
  )
}
