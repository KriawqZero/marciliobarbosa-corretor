import { useState, type FormEvent } from 'react'
import { Artes } from '@/components/divulgacao/artes'
import { channels, type Channel, type Listing } from '@/lib/divulgacao'
import { cn } from '@/lib/utils'
import { botao } from '../pedido'
import { campo, destinos, identidade, portal, rotulo, titulo, type Salvar } from './comum'
import { Xml } from './portais'

type Props = { item: Listing, salvar: Salvar }

function Referencia({ item, channel, salvar }: Props & { channel: Channel }) {
  const url = item.tasks.find(task => task.channel === channel)?.externalUrl
  function registrar(externalUrl: string) {
    void salvar({ ...identidade(item), action: 'referencia', channel, externalUrl },
      externalUrl ? 'Referência guardada na ficha.' : 'Referência desvinculada da ficha.')
  }

  function gravar(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    registrar(String(new FormData(event.currentTarget).get('url')).trim())
  }

  return (
    <details className="border-t border-cinza-200 pt-2" open={!!url}>
      <summary className="cursor-pointer py-3 font-semibold text-azul-escuro">Referência de anúncio existente</summary>
      <form className="space-y-3" onSubmit={gravar}>
        <p className="text-slate-600">Guarde o endereço para conferir a retirada depois. O sistema não acessa o anúncio.</p>
        <label className={rotulo}>
          Endereço no canal
          <input className={campo} type="url" name="url" defaultValue={url ?? ''} pattern="https://.+" required
            maxLength={500} placeholder="https://…" autoComplete="off" />
        </label>
        <div className="flex flex-wrap gap-2">
          <button type="submit" className={botao}>Guardar referência</button>
          {url && (
            <button type="button" className={botao} onClick={() => {
              if (window.confirm('Desvincular esse endereço da ficha? O anúncio original continuará como está.')) registrar('')
            }}>Desvincular endereço</button>
          )}
        </div>
      </form>
    </details>
  )
}

function Previa({ item, channel, salvar }: Props & { channel: Channel }) {
  const [feedback, setFeedback] = useState('')
  const task = item.tasks.find(entry => entry.channel === channel)
  const approved = item.state === 'aprovado' && item.selected.includes(channel)
  const issues = portal(channel) ? item.portalIssues[channel] : []
  const canCopy = approved && !issues.length && item.siteVisible
  const labels = { manter: 'Sem alterações', incluir: 'Inclusão pendente', retirar: 'Baixa pendente', atualizar: 'Atualização pendente' }

  async function copiar(texto: string) {
    try {
      await navigator.clipboard.writeText(texto)
      setFeedback('Copiado para a área de transferência.')
    } catch {
      setFeedback('Não foi possível copiar. Selecione o conteúdo e copie manualmente.')
    }
  }

  return (
    <div className="min-w-0 space-y-4">
      <div className="flex flex-wrap justify-between gap-2">
        <p className={cn('font-semibold', approved ? 'text-verde' : 'text-slate-600')}>
          {approved ? 'Canal aprovado para simulação' : 'Prévia sem aprovação vigente neste canal'}
        </p>
        {task && <p className="font-semibold text-azul-medio">{labels[task.action]}</p>}
      </div>
      <div className="space-y-3 rounded-lg border border-cinza-200 bg-slate-50 p-3 sm:p-4">
        <p className="whitespace-pre-line break-words leading-relaxed">{item.captions[channel]}</p>
        {!item.siteVisible && <p className="font-semibold text-amber-900">Link futuro. A ficha ainda está fora do site.</p>}
        <p className="break-all border-t border-cinza-200 pt-3 text-xs leading-relaxed text-azul-medio">{item.links[channel]}</p>
      </div>
      {canCopy && (
        <div className="flex flex-wrap items-center gap-2">
          <button className={botao} onClick={() => copiar(item.captions[channel])}>Copiar legenda</button>
          <button className={botao} onClick={() => copiar(item.links[channel])}>Copiar link</button>
          <span role="status" className="text-xs text-slate-700">{feedback}</span>
        </div>
      )}
      {portal(channel) && (issues.length || item.blockers.length || ['indisponivel', 'pausado', 'expirado'].includes(item.state) ? (
        <p className="rounded-lg bg-amber-50 p-3 text-amber-900">
          Modelo XML bloqueado. {issues.length ? issues.join(' ') : 'Confira os dados na aba Revisão.'}
        </p>
      ) : <Xml destino={channel} id={item.id} version={item.version} />)}
      {['facebook', 'grupo', 'instagram', 'google'].includes(channel) &&
        <Referencia item={item} channel={channel} salvar={salvar} />}
    </div>
  )
}

export function Materiais({ item, salvar }: Props) {
  const [channel, setChannel] = useState<Channel>(item.selected[0] ?? 'facebook')
  return (
    <section className="min-w-0 space-y-4">
      <h3 className={titulo}>Textos e links por canal</h3>
      <label className={rotulo}>
        Canal da prévia
        <select className={campo} value={channel} onChange={event => setChannel(event.target.value as Channel)}>
          {destinos.map(value => <option key={value} value={value}>{channels[value]}</option>)}
        </select>
      </label>
      <Previa key={`${channel}-${item.version}-${item.revision}`} channel={channel} item={item} salvar={salvar} />
      <Artes kit={item} />
    </section>
  )
}
