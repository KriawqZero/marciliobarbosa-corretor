'use client'

import { useState } from 'react'

export function ListaDeVisita({ children }: { children: React.ReactNode }) {
  const [marcados, setMarcados] = useState(0)

  return (
    <form
      aria-label="Checklist de visita"
      autoComplete="off"
      onChange={event => setMarcados(event.currentTarget.querySelectorAll('input:checked').length)}
      onReset={() => setMarcados(0)}
    >
      <div className="mt-6 mb-5 flex flex-wrap items-center justify-between gap-x-4 border-y border-cinza-200 py-3 print:my-3 print:py-1">
        <div>
          <h2 className="text-2xl font-semibold text-azul-escuro print:text-lg">Checklist de visita</h2>
          <p className="mt-1 text-sm text-slate-700 print:hidden">
            Marque os itens que já conferiu. Para guardar a lista, imprima ou salve em PDF antes de sair.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-x-4 text-sm print:hidden">
          <output aria-live="polite" className="text-slate-700 tabular-nums">
            {marcados === 1 ? '1 item marcado' : marcados + ' itens marcados'}
          </output>
          <button type="reset" disabled={!marcados}
            className="min-h-11 cursor-pointer font-semibold text-azul-medio enabled:hover:underline disabled:cursor-default disabled:text-cinza-600">
            Limpar
          </button>
          <button type="button" onClick={() => window.print()}
            className="inline-flex min-h-11 cursor-pointer items-center gap-2 font-semibold text-azul-escuro hover:underline">
            <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M6 8V2h12v6m0 10h4V8H2v10h4m0-4h12v8H6zM16 11h3" />
            </svg>
            Imprimir
          </button>
        </div>
      </div>
      {children}
    </form>
  )
}
