'use client'

import { useState } from 'react'

export function CopiarLink({ url }: { url: string }) {
  const [status, setStatus] = useState<'inicial' | 'copiado' | 'manual'>('inicial')

  async function copiar() {
    try {
      await navigator.clipboard.writeText(url)
      setStatus('copiado')
    } catch {
      setStatus('manual')
    }
  }

  return (
    <div className="max-w-full text-sm">
      <button type="button" onClick={copiar} aria-live="polite"
        className="inline-flex min-h-11 cursor-pointer items-center gap-2 font-semibold text-azul-medio hover:underline">
        <svg aria-hidden="true" width="17" height="17" viewBox="0 0 24 24" fill="none"
          stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <rect x="8" y="8" width="13" height="13" rx="2" />
          <path d="M4 16a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2" />
        </svg>
        {status === 'copiado' ? 'Link copiado' : 'Copiar link da seleção'}
      </button>
      {status === 'manual' && (
        <label className="mb-3 block text-slate-700">
          Selecione e copie este link
          <input type="text" readOnly value={url} onFocus={event => event.target.select()}
            className="mt-1 block min-h-11 w-full rounded-lg border border-cinza-200 px-3 text-base" />
        </label>
      )}
    </div>
  )
}
