import Link from 'next/link'
import { useState, type FormEvent } from 'react'
import { cn } from '@/lib/utils'
import { budgets, cities, kinds, timeframes, type Qualification } from '@/lib/qualificacao'

const etapas = {
  novo: 'Novo',
  assumido: 'Em atendimento',
  respondido: 'Respondido',
  visita_solicitada: 'Visita solicitada',
  visita_confirmada: 'Visita confirmada',
  visita_realizada: 'Visita realizada',
  proposta: 'Proposta',
  fechado: 'Negócio fechado',
  encerrado: 'Encerrado sem negócio',
}

const intencoes: Record<string, string> = {
  visita: 'Pedido de visita',
  duvida: 'Dúvida',
  busca: 'Busca de imóvel',
  anunciar: 'Anunciar um imóvel',
}

const periodos: Record<string, string> = {
  manha: 'Pela manhã',
  tarde: 'À tarde',
  qualquer: 'Sem preferência de horário',
}

export type Pedido = {
  id: string
  version: number
  protocol: string | null
  test?: boolean
  name: string
  phone: string | null
  email: string | null
  property: { title: string; slug: string; status: string } | null
  source: string
  intent: string
  period: string
  message: string
  stage: keyof typeof etapas
  nextAt: string | null
  createdAt: string
  firstReplyAt: string | null
  qualification: Qualification | null
  priority: string
  handoffAt: string | null
  privateIntake: boolean
  history: { stage: keyof typeof etapas; note: string | null; createdAt: string }[]
}

const horario = new Intl.DateTimeFormat('pt-BR', {
  timeZone: 'America/Campo_Grande', day: '2-digit', month: '2-digit', year: 'numeric',
  hour: '2-digit', minute: '2-digit',
})

function data(iso: string) {
  return horario.format(new Date(iso))
}

function Preferencias({ item }: { item: Pedido }) {
  const q = item.qualification
  const campos = [
    ['Referência', q?.reference],
    ['Cidade', q?.city && cities[q.city]],
    ['Tipo de imóvel', q?.kind && kinds[q.kind]],
    ['Faixa de preço', q?.budget && budgets[q.budget]],
    ['Prazo', q?.timeframe && timeframes[q.timeframe]],
  ].filter(([, value]) => value)
  if (!campos.length && !item.priority) return null
  return (
    <section aria-label="Preferências do interessado" className="rounded-lg bg-slate-50 p-3">
      {item.priority && <h3 className="font-semibold text-azul-escuro">{item.priority}</h3>}
      {!!campos.length && <dl className="mt-2 grid gap-2 sm:grid-cols-2">
        {campos.map(([label, value]) => (
          <div key={label}>
            <dt className="text-xs text-slate-600">{label}</dt>
            <dd className="font-medium text-azul-escuro">{value}</dd>
          </div>
        ))}
      </dl>}
    </section>
  )
}

function sugestao(item: Pedido) {
  const apresentacao = item.privateIntake && !item.handoffAt
    ? 'Aqui é da equipe de atendimento do Marcilio Barbosa.'
    : 'Aqui é o Marcílio, corretor de imóveis.'
  const saudacao = `Olá, ${item.name.trim().split(/\s+/)[0]}! ${apresentacao}`
  const imovel = item.property ? ` sobre o anúncio “${item.property.title}”` : ''
  if (item.stage === 'visita_realizada') {
    return `${saudacao} O que achou da visita? Se algum detalhe não funcionou para você, posso ajudar a procurar outra opção.`
  }
  if (item.property && item.property.status !== 'disponivel') {
    return `${saudacao} Recebi seu contato${imovel}. O imóvel está indisponível no momento. Você gostaria de conhecer opções parecidas?`
  }
  if (item.intent === 'visita' && !item.property) {
    return `${saudacao} Recebi seu pedido de visita. Pode confirmar o imóvel de interesse para que eu verifique a disponibilidade?`
  }
  if (item.intent === 'visita') {
    return `${saudacao} Recebi seu pedido de visita${imovel}. Qual dia seria melhor para você? Vou conferir os horários com o proprietário antes de confirmar.`
  }
  if (item.intent === 'anunciar') {
    return `${saudacao} Obrigado pelo interesse em anunciar seu imóvel. Podemos conversar sobre as características dele e o que você espera da negociação?`
  }
  if (item.intent === 'busca') {
    return `${saudacao} Vi o que você está procurando. Há alguma característica que não pode faltar no imóvel? Vou conferir as opções disponíveis.`
  }
  return `${saudacao} Recebi sua mensagem${imovel}. Vou conferir os detalhes para te responder com segurança. Qual é o melhor horário para conversarmos?`
}

export function Prazo({ item, now }: { item: Pedido; now: number }) {
  const atraso = !item.test && item.nextAt && new Date(item.nextAt).getTime() < now
  return (
    <span className={cn('text-xs font-semibold', atraso ? 'text-vermelho' : 'text-azul-medio')}>
      {etapas[item.stage]}
      {item.nextAt && !item.test && ` · ${atraso ? 'Atrasado desde' : 'Retorno até'} ${data(item.nextAt)}`}
    </span>
  )
}

function Resposta({ item }: { item: Pedido }) {
  const [rascunho, setTexto] = useState<string | null>(null)
  const texto = rascunho ?? sugestao(item)
  const [feedback, setFeedback] = useState('')

  async function copiar() {
    try {
      await navigator.clipboard.writeText(texto)
      setFeedback('Copiado. Nenhuma mensagem foi enviada.')
    } catch {
      setFeedback('Selecione o texto acima para copiar manualmente.')
    }
  }

  return (
    <details className="border-y border-cinza-200 py-3">
      <summary className="cursor-pointer font-semibold text-azul-medio">Sugestão de resposta</summary>
      <textarea
        className={cn(campo, 'mt-3')} aria-label="Rascunho da resposta" rows={4}
        value={texto} onChange={event => { setTexto(event.target.value); setFeedback('') }}
      />
      <div className="mt-1 flex flex-wrap items-center gap-x-3">
        <button type="button" disabled={!texto.trim()} onClick={copiar} className={botao}>Copiar texto</button>
        <span role="status" className="text-xs text-slate-600">{feedback || 'Revise antes de enviar pelo canal solicitado.'}</span>
      </div>
    </details>
  )
}

const campo = 'mt-1 block w-full min-w-0 rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-base font-normal text-slate-900 sm:text-sm'
export const botao = 'min-h-11 cursor-pointer rounded-lg border border-azul-medio/35 bg-white px-3 py-2 text-sm font-semibold text-azul-escuro transition-colors hover:bg-slate-50 disabled:cursor-default disabled:opacity-50'
export const destaque = 'min-h-11 cursor-pointer rounded-lg bg-azul-escuro px-4 py-2 text-sm font-semibold text-white hover:bg-azul-medio disabled:cursor-default disabled:opacity-50'

interface DetalhesProps {
  item: Pedido
  now: number
  busy: boolean
  onHandoff?: (note: string) => Promise<void>
  onSave: (body: { stage: string; note: string; nextAt?: string | null }) => Promise<void>
}

export function Detalhes({ item, now, busy, onSave, onHandoff }: DetalhesProps) {
  const [stage, setStage] = useState<Pedido['stage']>(item.stage)
  const [note, setNote] = useState('')
  const [next, setNext] = useState('')
  const [concluir, setConcluir] = useState(false)
  const [error, setError] = useState('')
  const finalizar = stage === 'encerrado' || stage === 'fechado'
  const encerrado = item.stage === 'encerrado' || item.stage === 'fechado'
  const disponivel = item.property?.status === 'disponivel'
  const visitaBloqueada = stage === 'visita_confirmada' && item.stage !== stage && !disponivel
  const triagem = !!onHandoff && item.privateIntake && !item.test && !item.handoffAt
  const podeRepassar = triagem && !!item.firstReplyAt && ['respondido', 'visita_solicitada'].includes(item.stage)
  const aguardaResposta = !item.firstReplyAt || (item.handoffAt && ['novo', 'assumido'].includes(item.stage))
  const mudouRetorno = stage !== item.stage || !!next || concluir

  function permiteEtapa(key: string) {
    if (key === item.stage) return true
    if (key === 'novo') return false
    if (!triagem) return true
    if (encerrado) return key === 'assumido'
    if (key === 'encerrado') return true
    if (item.stage === 'novo') return key === 'assumido'
    return key === 'respondido' || (key === 'visita_solicitada' && !!item.firstReplyAt)
  }

  function repassar() {
    if (!podeRepassar || mudouRetorno || busy) return
    const aviso = 'Repassar este atendimento ao corretor? Ele terá acesso ao contato, às preferências e a todo o histórico, incluindo as notas. O pedido sairá da sua fila.'
    if (window.confirm(aviso)) void onHandoff?.(note.trim())
  }

  async function salvar(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (visitaBloqueada) return
    setError('')
    // O horário digitado pertence a Mato Grosso do Sul (UTC−4), inclusive
    // para quem abre a fila em um aparelho configurado em outro fuso.
    const date = next && !finalizar && !concluir ? new Date(`${next}:00-04:00`) : null
    if (date && (!Number.isFinite(date.getTime()) || date.getTime() <= Date.now())) {
      setError('Escolha uma data futura no horário de Mato Grosso do Sul.')
      return
    }
    if (stage === 'encerrado' && !note.trim()) {
      setError('Registre o motivo do encerramento.')
      return
    }
    await onSave({ stage, note: note.trim(), nextAt: concluir ? null : date?.toISOString() })
  }

  return (
    <article className="min-w-0 space-y-4 break-words rounded-xl border border-cinza-200 bg-white p-4 text-sm shadow-sm sm:p-6">
      <div>
        <div className="mb-1 flex flex-wrap items-baseline justify-between gap-2">
          <Prazo item={item} now={now} />
          <span className="text-xs text-slate-500">{item.test && 'Teste · '}{item.protocol}</span>
        </div>
        <h2 className="text-2xl font-bold text-azul-escuro">{item.name}</h2>
        <p className="mt-1 text-slate-600">{intencoes[item.intent] ?? item.intent} · {item.source} · {data(item.createdAt)}</p>
        {item.handoffAt && <p className="mt-1 font-medium text-azul-medio">Recebido da triagem em {data(item.handoffAt)}</p>}
      </div>

      <Preferencias item={item} />
      {item.property && (
        <div>
          <Link className="font-semibold text-azul-medio underline underline-offset-4" target="_blank" rel="noreferrer" href={`/imovel/${item.property.slug}`}>
            {item.property.title}
          </Link>
        </div>
      )}
      {!disponivel && (!triagem || !!item.property) && (
        <p role="status" className="text-amber-900">
          {item.property ? 'Imóvel indisponível.' : 'Sem imóvel vinculado disponível.'} {triagem ? 'Consulte alternativas.' : 'A confirmação de visita está bloqueada.'}
        </p>
      )}
      <p className="whitespace-pre-wrap rounded-r-lg border-l-2 border-dourado bg-amber-50/60 p-3 leading-relaxed">{item.message}</p>
      <div>
        <p className="mb-2 text-slate-600">{periodos[item.period] ?? item.period}</p>
        <div className="flex flex-wrap gap-2">
          {item.phone && <a className={cn(botao, 'inline-flex items-center')} href={`tel:${item.phone.replace(/[^+\d]/g, '')}`}>Ligar · {item.phone}</a>}
          {item.email && <a className={cn(botao, 'max-w-full [overflow-wrap:anywhere]')} href={`mailto:${encodeURIComponent(item.email).replace('%40', '@')}`}>{item.email}</a>}
        </div>
        {item.firstReplyAt && <p className="mt-2 text-xs text-slate-600">Primeira resposta{item.privateIntake && ' da triagem'} em {data(item.firstReplyAt)}</p>}
      </div>
      {!encerrado && <Resposta item={item} />}

      <form onSubmit={salvar}>
        <fieldset disabled={busy} className="min-w-0 space-y-3">
          <legend className="mb-2 font-semibold text-azul-escuro">Registrar atendimento</legend>
          <div className="flex flex-wrap gap-2">
            {(item.stage === 'novo' || encerrado) && (
              <button type="button" className={botao} onClick={() => setStage('assumido')}>
                {encerrado ? 'Reabrir' : 'Assumir'}
              </button>
            )}
            {aguardaResposta && !encerrado && permiteEtapa('respondido') && (
              <button type="button" className={botao} onClick={() => setStage('respondido')}>Já respondi</button>
            )}
            {!encerrado && <button type="button" className={botao} onClick={() => setStage('encerrado')}>Encerrar</button>}
          </div>
          <div className="grid gap-3 xl:grid-cols-2">
            <label className="min-w-0 font-medium">Etapa
              <select className={campo} value={stage} onChange={event => setStage(event.target.value as Pedido['stage'])}>
                {Object.entries(etapas).map(([key, label]) => (
                  permiteEtapa(key) ? (
                    <option key={key} value={key} disabled={key === 'visita_confirmada' && !disponivel}>{label}</option>
                  ) : null
                ))}
              </select>
            </label>
            {!finalizar && <label className="min-w-0 font-medium">Próximo retorno (MS)
              <input className={cn(campo, 'disabled:bg-slate-100')} type="datetime-local" disabled={concluir} value={next} onChange={event => setNext(event.target.value)} />
            </label>}
          </div>
          {!finalizar && item.firstReplyAt && item.nextAt && (
            <label className="flex min-h-11 cursor-pointer items-center gap-2 text-sm font-medium">
              <input type="checkbox" className="h-5 w-5 shrink-0 accent-azul-escuro"
                checked={concluir} onChange={event => setConcluir(event.target.checked)} />
              Concluir lembrete de retorno
            </label>
          )}
          <label className="block font-medium">
            {stage === 'encerrado' ? 'Motivo do encerramento' : 'Nota interna'}
            <textarea className={campo} rows={2} maxLength={500} required={stage === 'encerrado'} value={note} onChange={event => setNote(event.target.value)} />
          </label>
          {error && <p className="text-vermelho" role="alert">{error}</p>}
          <button className={destaque} disabled={visitaBloqueada || (stage === item.stage && !note.trim() && !concluir && (!next || finalizar))}>
            {busy ? 'Salvando…' : 'Salvar atendimento'}
          </button>
          {triagem && !encerrado && (
            <div className="space-y-2 border-t border-cinza-200 pt-3">
              {podeRepassar ? (
                <>
                  <p className="text-sm text-slate-600">
                    {mudouRetorno ? 'Salve a mudança de etapa ou de retorno antes do repasse.'
                      : 'O corretor receberá o contato e o histórico na fila dele. Use a nota interna para resumir o que foi combinado.'}
                  </p>
                  <button className={botao} type="button" disabled={mudouRetorno} onClick={repassar}>Repassar ao corretor</button>
                </>
              ) : (
                <p className="text-sm text-slate-600">
                  {item.stage === 'novo'
                    ? 'Selecione “Assumir” e salve para iniciar a triagem. O pedido fica com você até o repasse.'
                    : 'Depois de falar com a pessoa, salve a etapa “Respondido” para liberar o repasse.'}
                </p>
              )}
            </div>
          )}
        </fieldset>
      </form>

      <details className="border-t border-cinza-200 pt-3">
        <summary className="cursor-pointer font-medium text-azul-medio">Histórico ({item.history.length})</summary>
        <ol className="divide-y divide-cinza-200">
          {item.history.map((entry, index) => (
            <li key={index} className="py-3">
              <p className="font-semibold">{etapas[entry.stage]} <span className="text-xs font-normal text-slate-600">· {data(entry.createdAt)}</span></p>
              {entry.note && <p className="mt-1 whitespace-pre-wrap">{entry.note}</p>}
            </li>
          ))}
        </ol>
      </details>
    </article>
  )
}
