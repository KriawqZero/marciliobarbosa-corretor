import { useState } from 'react'
import { channels, portals, type Portal, type Preview } from '@/lib/divulgacao'
import { cn } from '@/lib/utils'
import { botao, destaque } from '../pedido'
import { endpoint, falha, painel, solicitar, titulo, type Salvar } from './comum'

type XmlProps = { destino: Portal } & ({ stamp: string } | { id: string, version: string })

export function Xml({ destino, ...params }: XmlProps) {
  const [xml, setXml] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const individual = 'id' in params

  async function abrir() {
    setBusy(true)
    setError('')
    try {
      const query = new URLSearchParams({ portal: destino, ...params })
      const result = await solicitar(`${endpoint}/xml?${query}`)
      const text = await result.text()
      if (!result.headers.get('content-type')?.includes('xml') || !text.trim()) {
        throw new Error('Prévia indisponível. Atualize a carteira e confira os dados.')
      }
      setXml(text)
    } catch (cause) {
      setError(falha(cause))
    } finally {
      setBusy(false)
    }
  }

  function baixar() {
    const link = document.createElement('a')
    link.href = URL.createObjectURL(new Blob([xml], { type: 'application/xml' }))
    link.download = `previa-${destino}-${individual ? 'ficha' : 'carteira'}.xml`
    link.click()
    window.setTimeout(() => URL.revokeObjectURL(link.href), 1000)
  }

  return (
    <div className="min-w-0">
      <div className="flex flex-wrap gap-2">
        <button type="button" className={botao} disabled={busy} aria-expanded={!!xml}
          onClick={() => xml ? setXml('') : void abrir()}>
          {busy ? 'Carregando…' : xml ? 'Fechar prévia' : individual ? 'Modelo XML da ficha' : 'Ver XML completo'}
        </button>
        {xml && <button type="button" className={botao} onClick={baixar}>Baixar XML privado</button>}
      </div>
      {error && <p className="mt-2 text-vermelho" role="alert">{error}</p>}
      {xml && (
        <pre tabIndex={0} aria-label={`Prévia de ${channels[destino]}`}
          className="mt-3 max-h-80 overflow-auto rounded-lg bg-slate-900 p-4 text-xs leading-relaxed text-slate-100">{xml}</pre>
      )}
    </div>
  )
}

type Feed = Preview['feeds'][Portal]

export function mudancas(feed: Feed) {
  return feed.added.length + feed.changed.length + feed.removed.length
}

export function Portais({ feeds, salvar }: { feeds: Preview['feeds'], salvar: Salvar }) {
  return (
    <section className="space-y-4 text-sm">
      <div>
        <h2 className={titulo}>Simulação de cargas completas</h2>
        <p className="mt-1 text-slate-600">
          Confira as diferenças em relação à última simulação de cada portal. Só entram os imóveis aprovados para esse canal e sem bloqueios.
          Os arquivos desta tela são prévias. A integração do CRECI usa uma URL separada e só inclui fichas com liberação real.
        </p>
      </div>
      {portals.map(destino => {
        const feed = feeds[destino]
        const empty = !feed.codes.length
        const groups = [
          ['Retiradas', feed.removed], ['Inclusões', feed.added], ['Alterações', feed.changed],
          ['Fora da carga por pendências', feed.blocked], ['Carteira resultante', feed.codes],
        ] as const

        function simular() {
          if (empty && !window.confirm(`A simulação de ${channels[destino]} ficará vazia. Confirma a baixa simulada de todos os imóveis desse portal?`)) return
          void salvar({
            action: 'carga', portal: destino, stamp: feed.stamp, ...(empty && { confirmEmpty: true }),
          }, `Simulação de ${channels[destino]} registrada. Nenhum arquivo foi enviado.`)
        }

        return (
          <article key={destino + feed.stamp} className={cn(painel, 'space-y-4')}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className={titulo}>{channels[destino]}</h3>
              <span className="font-semibold text-azul-medio">
                {feed.codes.length} {feed.codes.length === 1 ? 'imóvel' : 'imóveis'} no XML
              </span>
            </div>
            <div className="divide-y divide-cinza-200 border-y border-cinza-200">
              {groups.map(([label, entries]) => entries.length > 0 && (
                <details key={label} open={entries === feed.removed} className="py-1">
                  <summary className={cn('cursor-pointer py-2.5 font-semibold', entries === feed.removed ? 'text-vermelho' : 'text-slate-700')}>
                    {label} ({entries.length})
                  </summary>
                  <ul className="mb-2 max-h-56 space-y-1 overflow-auto pl-4 text-slate-700">
                    {entries.map((entry, index) => <li key={index}>{entry}</li>)}
                  </ul>
                </details>
              ))}
            </div>
            {empty && <p className="text-slate-600">Sem fichas elegíveis. O XML vazio fica bloqueado para download.</p>}
            {!mudancas(feed) && <p className="text-slate-600">Sem alterações para simular.</p>}
            {!!mudancas(feed) && (
              <button className={destaque} onClick={simular}>
                {empty ? 'Simular baixa de toda a carga' : 'Simular carga completa'}
              </button>
            )}
            {!empty && <Xml destino={destino} stamp={feed.stamp} />}
          </article>
        )
      })}
    </section>
  )
}
