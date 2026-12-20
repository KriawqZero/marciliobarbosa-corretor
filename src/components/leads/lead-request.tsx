'use client'

import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Button } from '@/components/ui/button'
import { getLeadSource } from '@/lib/lead-source'
import { BROKER_PHONE_DISPLAY, BROKER_PHONE_TEL } from '@/lib/constants'
import { formatPrice } from '@/lib/format'
import { budgets, cities, kinds, timeframes } from '@/lib/qualificacao'
import type { SearchPreferences } from '@/lib/filtros-selecao'

type Intent = 'visita' | 'duvida' | 'busca' | 'anunciar'
type Match = { code: string; title: string; href: string; price: number }
type Props =
  | { context: 'property'; propertyId: string }
  | { context: 'contact'; test: boolean }
  | { context: 'triage'; preferences?: SearchPreferences; visit?: boolean }
  | { context: 'selection'; reference: string; visit: boolean }
  | { context: 'search' | 'unavailable'; criteria: string }

function currentSource() {
  const params = new URLSearchParams(window.location.search)
  return getLeadSource(params.get('ref'), params.get('utm_source')) ?? 'site'
}

const fieldStyle = 'mt-1 block min-h-12 w-full rounded-lg border border-cinza-200 bg-white px-3 py-2.5 text-base font-normal text-cinza-900 placeholder:text-cinza-600 focus:border-azul-medio'
const labelStyle = 'block text-sm font-medium text-cinza-900'
const hours = 'De segunda a sexta, das 7h às 17h, e aos sábados, das 7h às 12h, no horário de MS.'

function Choice({ name, label, options, initial }: { name: string; label: string; options: Record<string, string>; initial?: string }) {
  return (
    <label className={labelStyle}>
      {label}
      <select className={fieldStyle} name={name} defaultValue={initial ?? ''}>
        <option value="">Em aberto</option>
        {Object.entries(options).map(([value, text]) => <option key={value} value={value}>{text}</option>)}
      </select>
    </label>
  )
}

function Interests({ intent, property, preferences }: { intent: Intent; property: boolean; preferences?: SearchPreferences }) {
  const fields = (
    <div className="grid gap-3 sm:grid-cols-2">
      <Choice name="city" label="Cidade" options={cities} initial={preferences?.city} />
      <Choice name="kind" label="Tipo de imóvel" options={kinds} initial={preferences?.kind} />
      {intent !== 'anunciar' && <Choice name="budget" label="Faixa de preço" options={budgets} initial={preferences?.budget} />}
      <Choice name="timeframe" label={intent === 'anunciar' ? 'Quando pretende anunciar?' : 'Qual é o seu prazo?'} options={timeframes} />
    </div>
  )
  if (property) {
    return (
      <details className="rounded-lg bg-cinza-50 px-3 open:pb-3">
        <summary className="cursor-pointer py-3 text-sm font-semibold text-azul-escuro">
          Incluir preferências para outras opções (opcional)
        </summary>
        {fields}
      </details>
    )
  }
  return (
    <fieldset className="min-w-0 border-y border-cinza-200 pb-4 pt-2">
      <legend className="pr-2 text-sm font-semibold text-azul-medio">
        {intent === 'anunciar' ? 'Sobre o seu imóvel' : 'Sobre a sua busca'} (opcional)
      </legend>
      {fields}
    </fieldset>
  )
}

export function ContactRequest() {
  const test = useSearchParams().get('teste') === '1'
  return <LeadRequest key={test ? 'test' : 'public'} context="contact" test={test} />
}

// As fichas têm cache público. A consulta independente mantém o formulário
// fechado até o servidor confirmar que há atendimento para novos pedidos.
export function LeadRequest(props: Props) {
  const test = props.context === 'contact' && props.test
  const [source, setSource] = useState<string | null>()
  useEffect(() => {
    const controller = new AbortController()
    fetch(test ? '/api/leads/status?teste=1' : '/api/leads/status', {
      cache: 'no-store',
      referrerPolicy: 'origin',
      signal: controller.signal,
    })
      .then(response => response.ok ? response.json() : null)
      .then(data => {
        if (!controller.signal.aborted) {
          setSource(data?.enabled === true && (data.test === true) === test ? currentSource() : null)
        }
      })
      .catch(() => { if (!controller.signal.aborted) setSource(null) })
    return () => controller.abort()
  }, [test])

  if (!source) {
    if (props.context !== 'triage' && props.context !== 'selection') return null
    return (
      <p role="status" className="mt-6 text-sm text-slate-700">
        {source === null ? 'O formulário está indisponível no momento. Veja as outras formas de contato abaixo.' : 'Carregando formulário…'}
      </p>
    )
  }
  return <RequestForm {...props} source={source} />
}

function RequestForm(props: Props & { source: string }) {
  const test = props.context === 'contact' && props.test
  const selected = props.context === 'selection'
  const onProperty = props.context === 'property' || selected
  const onContact = props.context === 'contact'
  const triage = props.context === 'triage'
  const qualify = triage || selected || (onProperty && props.source !== 'site')
  const [intent, setIntent] = useState<Intent | null>(
    selected ? (props.visit ? 'visita' : 'duvida') : onContact ? 'duvida' : onProperty ? null :
      triage && props.visit ? 'visita' : 'busca'
  )
  const preferences = triage && intent !== 'anunciar' ? props.preferences : undefined
  const [phone, setPhone] = useState(true)
  const [error, setError] = useState('')
  const [sending, setSending] = useState(false)
  const [protocol, setProtocol] = useState('')
  const [matches, setMatches] = useState<Match[]>([])
  const request = useRef<{ id: string; payload: string } | null>(null)
  const posting = useRef(false)
  const result = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (protocol) result.current?.focus()
  }, [protocol])

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!intent || posting.current) return
    const data = new FormData(event.currentTarget)
    const read = (field: string) => String(data.get(field) || '').trim()
    const name = read('name')
    if (name.length < 2) {
      setError('Informe seu nome com pelo menos duas letras.')
      return
    }
    const number = read('phone').replace(/\D/g, '')
    if (phone && (!/^[+()\s.\d-]+$/.test(read('phone')) || !/^(55)?[1-9]{2}\d{8,9}$/.test(number))) {
      setError('Confira o telefone com DDD. Por exemplo, (67) 99999-9999.')
      return
    }

    const reference = selected ? props.reference : read('reference').toUpperCase()
    const needsReference = triage && intent === 'visita'
    if ((needsReference || reference) && !/^MB(?:\d{2}|[0-9A-F]{12})$/.test(reference)) {
      setError(needsReference ? 'Para pedir uma visita, informe o código do imóvel, como MB14.' :
        'Confira a referência do anúncio, como MB14, ou deixe em branco.')
      return
    }
    const qualification = Object.fromEntries(
      ['city', 'kind', 'timeframe', 'budget'].filter(key => read(key)).map(key => [key, read(key)])
    )
    if (reference) qualification.reference = reference

    posting.current = true
    setSending(true)
    setError('')
    try {
      const fields = {
        name,
        intent,
        ...(phone ? { phone: number } : { email: read('email') }),
        period: phone ? read('period') : 'qualquer',
        preference: phone ? 'telefone' : 'email',
        propertyId: props.context === 'property' ? props.propertyId : undefined,
        message: read('message') || undefined,
        source: currentSource(),
        qualification: qualify && Object.keys(qualification).length ? qualification : undefined,
        website: read('website'),
      }
      // Uma resposta perdida pode ser reenviada sem criar um segundo atendimento.
      const payload = JSON.stringify(fields)
      if (request.current?.payload !== payload) {
        request.current = { id: crypto.randomUUID(), payload }
      }
      const response = await fetch(test ? '/api/leads?teste=1' : '/api/leads', {
        method: 'POST',
        referrerPolicy: 'origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...fields, requestId: request.current.id }),
        signal: AbortSignal.timeout?.(15000),
      })
      const body = await response.json()
      if (!response.ok || typeof body?.protocol !== 'string' || !body.protocol) {
        setError(typeof body?.error === 'string' ? body.error : 'Não foi possível confirmar o recebimento. Tente novamente.')
        return
      }
      request.current = null
      if (!test && Array.isArray(body.matches)) {
        // O servidor conhece as faixas, mas não o bairro e o teto exato da mensagem.
        const keepFilters = !reference && preferences?.criteria && fields.message?.startsWith(preferences.criteria)
        setMatches(keepFilters ? body.matches.filter((match: Match) =>
          (!preferences.maxPrice || match.price <= preferences.maxPrice) &&
          (!preferences.districtCodes || preferences.districtCodes.includes(match.code))
        ) : body.matches)
      }
      setProtocol(body.protocol)
    } catch {
      setError('Não foi possível confirmar o recebimento. Verifique a conexão e tente novamente.')
    } finally {
      posting.current = false
      setSending(false)
    }
  }

  if (protocol) {
    return (
      <div ref={result} role="status" tabIndex={-1} className="mt-6 scroll-mt-24 rounded-xl border border-verde/20 bg-verde/5 p-5 text-sm leading-relaxed">
        <h2 className="mb-2 text-xl font-bold text-verde">{test ? 'Teste recebido' : 'Pedido recebido'}</h2>
        {test ? (
          <p>Pedido privado de teste. Nenhum aviso externo foi enviado.</p>
        ) : (
          <>
            <p>A equipe recebeu seu pedido de retorno por {phone ? 'telefone' : 'e-mail'}.
              {intent === 'visita' && ' A visita ainda precisa ser confirmada.'}
            </p>
            <p className="mt-1">{hours}</p>
          </>
        )}
        <p className="mt-3 break-words font-semibold text-azul-escuro">Protocolo {protocol}</p>
        {!!matches.length && (
          <div className="mt-5 border-t border-verde/20 pt-4">
            <h3 className="text-lg font-semibold text-azul-escuro">Imóveis que combinam com a sua busca</h3>
            <ul className="mt-2 divide-y divide-verde/20">
              {matches.map(match => (
                <li key={match.code}>
                  <Link href={match.href} prefetch={false} className="block py-3 font-medium text-azul-escuro hover:underline">
                    <span className="block text-xs font-semibold tracking-wide">{match.code} · {formatPrice(match.price)}</span>
                    {match.title} <span aria-hidden="true">→</span>
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    )
  }

  return (
    <section className="mx-auto mt-6 max-w-3xl rounded-xl border border-cinza-200 bg-white p-5 sm:p-6">
      <form onSubmit={submit} aria-busy={sending} method="post">
        <fieldset disabled={sending} className="min-w-0 space-y-4">
          <legend className="mb-3 font-heading text-xl font-bold text-azul-escuro">
            {triage ? 'Como podemos ajudar?' : onContact ? 'Prefere receber um retorno?' : onProperty ? 'Interesse neste imóvel?' : 'Quer ajuda para encontrar outra opção?'}
          </legend>

          {test && (
            <p className="rounded-lg bg-dourado-claro p-3 text-sm text-azul-escuro">
              <strong>Teste privado.</strong> Use apenas dados fictícios. Nenhum aviso externo será enviado.
            </p>
          )}

          {onProperty && (
            <div className="grid gap-2 sm:grid-cols-2">
              {(['visita', 'duvida'] as const).map(value => (
                <Button
                  key={value}
                  type="button"
                  variant={intent === value || (!intent && value === 'visita') ? 'primary' : 'secondary'}
                  aria-pressed={intent === value}
                  onClick={() => setIntent(value)}
                >
                  {value === 'visita' ? 'Quero visitar' : 'Tirar uma dúvida'}
                </Button>
              ))}
            </div>
          )}

          {(onContact || triage) && (
            <div className={triage && intent !== 'anunciar' ? 'grid gap-3 sm:grid-cols-2' : ''}>
              <label className={labelStyle}>
                {triage ? 'Seu objetivo' : 'Como podemos ajudar?'}
                <select name="intent" value={intent ?? ''} onChange={e => {
                  setIntent(e.target.value as Intent)
                  setError('')
                }} className={fieldStyle}>
                  <option value="duvida">Tirar uma dúvida</option>
                  <option value="busca">Encontrar um imóvel</option>
                  {triage && <option value="visita">Quero visitar um imóvel</option>}
                  <option value="anunciar">Anunciar meu imóvel</option>
                </select>
              </label>
              {triage && intent !== 'anunciar' && (
                <label className={labelStyle}>
                  Referência do anúncio <span className="font-normal text-cinza-600">{intent === 'visita' ? '(obrigatória)' : '(opcional)'}</span>
                  <input name="reference" required={intent === 'visita'} autoComplete="off" autoCapitalize="characters" maxLength={14} placeholder="Ex. MB14"
                    className={fieldStyle} />
                </label>
              )}
            </div>
          )}

          {intent && (
            <>
              {intent === 'busca' && !triage && (
                <p className="text-sm text-cinza-600">
                  {props.context === 'unavailable' && 'Este imóvel está indisponível. '}
                  Conte o que procura para receber uma sugestão da equipe. Este pedido vale apenas para esta busca.
                </p>
              )}
              {qualify && <Interests key={preferences?.city || preferences?.kind ? 'prefilled' : 'open'} intent={intent}
                property={onProperty} preferences={preferences} />}
              <label className={labelStyle}>
                Primeiro nome
                <input name="name" required minLength={2} maxLength={80} autoComplete="given-name" className={fieldStyle} />
              </label>
              <div className="grid gap-4 sm:grid-cols-2">
                <label className={labelStyle}>
                  Como prefere receber o retorno?
                  <select name="preference" className={fieldStyle} value={phone ? 'telefone' : 'email'} onChange={e => setPhone(e.target.value === 'telefone')}>
                    <option value="telefone">Ligação</option>
                    <option value="email">E-mail</option>
                  </select>
                </label>
                {phone ? (
                  <label key="phone" className={labelStyle}>
                    Telefone com DDD
                    <input type="tel" name="phone" required autoComplete="tel" maxLength={22} inputMode="tel" placeholder="(67) 99999-9999" className={fieldStyle} />
                  </label>
                ) : (
                  <label key="email" className={labelStyle}>
                    Seu e-mail
                    <input type="email" name="email" required autoComplete="email" maxLength={180} placeholder="voce@exemplo.com" className={fieldStyle} />
                  </label>
                )}
              </div>
              {phone && (
                <label className={labelStyle}>
                  Melhor período para ligar
                  <select name="period" className={fieldStyle}>
                    <option value="qualquer">Sem preferência</option>
                    <option value="manha">De manhã</option>
                    <option value="tarde">À tarde</option>
                  </select>
                </label>
              )}
              <label className={labelStyle}>
                Mensagem <span className="font-normal text-cinza-600">(opcional)</span>
                <textarea
                  name="message"
                  className={fieldStyle}
                  maxLength={1000}
                  rows={3}
                  key={preferences?.criteria ? 'prefilled' : 'open'}
                  defaultValue={'criteria' in props ? props.criteria : preferences?.criteria ?? ''}
                  placeholder={intent === 'visita' ? 'Quais dias seriam melhores para a visita?' :
                    intent === 'anunciar' ? 'Qual é o tipo, a cidade e o bairro do imóvel?' :
                    triage ? 'Informe o bairro ou conte o que é importante para você.' :
                      intent === 'busca' ? 'Cidade, bairro, tipo de imóvel e faixa de preço' : 'O que gostaria de saber?'}
                />
              </label>
              <input type="text" name="website" tabIndex={-1} autoComplete="off" hidden aria-hidden="true" />
              <p className="text-sm text-cinza-600">
                {hours} {intent === 'visita' && 'A visita depende de confirmação de disponibilidade.'}
              </p>
              <p className="text-xs leading-relaxed text-cinza-600">
                Ao enviar, você autoriza a equipe e o corretor a usar seus dados para atender a este pedido. Não envie documentos ou dados bancários.{' '}
                <Link href="/privacidade" target="_blank" rel="noopener noreferrer" className="font-medium text-azul-escuro underline underline-offset-2">
                  Política de Privacidade<span className="sr-only"> (abre em nova aba)</span>
                </Link>
              </p>
              {error && (
                <p role="alert" className="text-sm text-vermelho">
                  {error}
                  {!triage && <> Você também pode ligar para <a href={`tel:${BROKER_PHONE_TEL}`} className="underline">{BROKER_PHONE_DISPLAY}</a>.</>}
                </p>
              )}
              <Button type="submit" className="w-full disabled:opacity-60 sm:w-auto">
                {sending ? 'Enviando…' : intent === 'visita' ? 'Solicitar visita' : 'Pedir retorno'}
              </Button>
            </>
          )}
        </fieldset>
      </form>
    </section>
  )
}
