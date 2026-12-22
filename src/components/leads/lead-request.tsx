'use client'

import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Button } from '@/components/ui/button'
import { getLeadSource } from '@/lib/lead-source'
import { BROKER_PHONE_DISPLAY, BROKER_PHONE_TEL } from '@/lib/constants'

type Intent = 'visita' | 'duvida' | 'busca' | 'anunciar'
type Props =
  | { context: 'property'; propertyId: string }
  | { context: 'contact'; test: boolean }
  | { context: 'search' | 'unavailable'; criteria: string }

function currentSource() {
  const params = new URLSearchParams(window.location.search)
  return getLeadSource(params.get('ref'), params.get('utm_source')) ?? 'site'
}

const fieldStyle = 'mt-1 block min-h-12 w-full rounded-lg border border-cinza-200 bg-white px-3 py-2.5 text-base font-normal text-cinza-900 placeholder:text-cinza-600 focus:border-azul-medio'
const labelStyle = 'block text-sm font-medium text-cinza-900'
const hours = 'De segunda a sexta, das 7h às 17h, e aos sábados, das 7h às 12h, no horário de MS.'

export function ContactRequest() {
  const test = useSearchParams().get('teste') === '1'
  return <LeadRequest key={test ? 'test' : 'public'} context="contact" test={test} />
}

// As fichas têm cache público. A consulta independente mantém o formulário
// fechado até o servidor confirmar que há atendimento para novos pedidos.
export function LeadRequest(props: Props) {
  const test = props.context === 'contact' && props.test
  const [enabled, setEnabled] = useState(false)
  useEffect(() => {
    const controller = new AbortController()
    fetch(test ? '/api/leads/status?teste=1' : '/api/leads/status', {
      cache: 'no-store',
      referrerPolicy: 'origin',
      signal: controller.signal,
    })
      .then(response => response.ok ? response.json() : null)
      .then(data => {
        if (!controller.signal.aborted) setEnabled(data?.enabled === true && (data.test === true) === test)
      })
      .catch(() => { /* Os contatos diretos continuam disponíveis. */ })
    return () => controller.abort()
  }, [test])

  if (!enabled) return null
  return <RequestForm {...props} />
}

function RequestForm(props: Props) {
  const test = props.context === 'contact' && props.test
  const onProperty = props.context === 'property'
  const onContact = props.context === 'contact'
  const [intent, setIntent] = useState<Intent | null>(onContact ? 'duvida' : onProperty ? null : 'busca')
  const [phone, setPhone] = useState(true)
  const [error, setError] = useState('')
  const [sending, setSending] = useState(false)
  const [protocol, setProtocol] = useState('')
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
            <p>O corretor vai entrar em contato por {phone ? 'telefone' : 'e-mail'}.
              {intent === 'visita' && ' A visita ainda precisa ser confirmada.'}
            </p>
            <p className="mt-1">{hours}</p>
          </>
        )}
        <p className="mt-3 break-words font-semibold text-azul-escuro">Protocolo {protocol}</p>
      </div>
    )
  }

  return (
    <section className="mx-auto mt-6 max-w-3xl rounded-xl border border-cinza-200 bg-white p-5 sm:p-6">
      <form onSubmit={submit} aria-busy={sending} method="post">
        <fieldset disabled={sending} className="min-w-0 space-y-4">
          <legend className="mb-3 font-heading text-xl font-bold text-azul-escuro">
            {onContact ? 'Prefere que eu entre em contato?' : onProperty ? 'Interesse neste imóvel?' : 'Quer ajuda para encontrar outra opção?'}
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

          {onContact && (
            <label className={labelStyle}>
              Como posso ajudar?
              <select name="intent" value={intent ?? ''} onChange={e => setIntent(e.target.value as Intent)} className={fieldStyle}>
                <option value="duvida">Tirar uma dúvida</option>
                <option value="busca">Encontrar um imóvel</option>
                <option value="anunciar">Anunciar meu imóvel</option>
              </select>
            </label>
          )}

          {intent && (
            <>
              {intent === 'busca' && (
                <p className="text-sm text-cinza-600">
                  {props.context === 'unavailable' && 'Este imóvel está indisponível. '}
                  Conte o que procura para receber uma sugestão do corretor. Este pedido vale apenas para esta busca.
                </p>
              )}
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
                  defaultValue={'criteria' in props ? props.criteria : ''}
                  placeholder={intent === 'anunciar' ? 'Qual é o tipo, a cidade e o bairro do imóvel?' :
                    intent === 'busca' ? 'Cidade, bairro, tipo de imóvel e faixa de preço' :
                      intent === 'visita' ? 'Quais dias seriam melhores para a visita?' : 'O que gostaria de saber?'}
                />
              </label>
              <input type="text" name="website" tabIndex={-1} autoComplete="off" hidden aria-hidden="true" />
              <p className="text-sm text-cinza-600">
                {hours} {intent === 'visita' && 'O corretor vai confirmar a disponibilidade antes de marcar a visita.'}
              </p>
              <p className="text-xs leading-relaxed text-cinza-600">
                Ao enviar, você autoriza o uso dos seus dados para atender a este pedido.{' '}
                <Link href="/privacidade" target="_blank" rel="noopener noreferrer" className="font-medium text-azul-escuro underline underline-offset-2">
                  Política de Privacidade<span className="sr-only"> (abre em nova aba)</span>
                </Link>
              </p>
              {error && (
                <p role="alert" className="text-sm text-vermelho">
                  {error} Você também pode ligar para{' '}
                  <a href={`tel:${BROKER_PHONE_TEL}`} className="underline">{BROKER_PHONE_DISPLAY}</a>.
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
