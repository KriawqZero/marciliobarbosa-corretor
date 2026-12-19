'use client'

import { useState, type FormEvent } from 'react'

const field = 'mt-1 block w-full rounded-lg border border-slate-300 bg-white px-3 py-3 text-base font-normal text-slate-900'

export function Login() {
  const [activate, setActivate] = useState(false)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    setError('')
    if (activate && form.get('password') !== form.get('repeat')) {
      setError('As duas senhas precisam ser iguais.')
      return
    }
    setBusy(true)
    try {
      const response = await fetch('/api/gestao/sessao', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: activate ? 'ativar' : 'entrar', token: String(form.get('token') || '').trim(),
          email: form.get('email'), password: form.get('password') }),
      })
      if (response.ok) {
        window.location.replace('/gestao')
        return
      }
      setError((await response.json()).error || 'Não foi possível entrar.')
    } catch { setError('Verifique sua conexão e tente novamente.') }
    setBusy(false)
  }
  return (
    <section className="mx-auto max-w-lg px-4 py-10 sm:py-16">
      <p className="text-xs font-semibold uppercase tracking-widest text-azul-medio">Área privada</p>
      <h1 className="mt-2 text-3xl font-bold text-azul-escuro">{activate ? 'Ative seu acesso' : 'Atendimento'}</h1>
      <p className="mt-2 text-sm leading-relaxed text-slate-600">
        {activate ? 'Use o código individual recebido e escolha seu e-mail de acesso e uma senha.' : 'Entre para acompanhar os pedidos recebidos pelo site.'}
      </p>
      <form key={String(activate)} onSubmit={submit} method="post" className="mt-6 space-y-4 rounded-xl border border-cinza-200 bg-white p-5 text-sm font-medium shadow-sm sm:p-7">
        {activate && <label className="block">Código de ativação
          <input className={field} type="password" autoComplete="off" name="token" required />
        </label>}
        <label className="block">E-mail
          <input type="email" name="email" autoComplete="username" maxLength={180} className={field} required />
        </label>
        <label className="block">Senha
          <input type="password" name="password" autoComplete={activate ? 'new-password' : 'current-password'} minLength={activate ? 12 : 1} className={field} required />
          {activate && <span className="mt-1 block text-xs text-slate-600">Use pelo menos 12 caracteres.</span>}
        </label>
        {activate && <label className="block">Confirme a senha
          <input type="password" name="repeat" autoComplete="new-password" className={field} required />
        </label>}
        {error && <p role="alert" className="text-vermelho">{error}</p>}
        <button className="w-full rounded-lg bg-azul-escuro px-4 py-3 font-semibold text-white hover:bg-azul-medio disabled:opacity-60" disabled={busy}>
          {busy ? 'Aguarde…' : activate ? 'Criar meu acesso' : 'Entrar'}
        </button>
      </form>
      <button className="mt-4 text-sm font-semibold text-azul-medio underline underline-offset-4" disabled={busy}
        onClick={() => { setActivate(!activate); setError('') }}>
        {activate ? 'Já tenho acesso' : 'Primeiro acesso com código'}
      </button>
    </section>
  )
}
