'use client'

import { useEffect, useRef, useState } from 'react'
import type { Kit } from '@/lib/divulgacao'
import { cn } from '@/lib/utils'
import type { Format } from './arte-canvas'

const layouts = {
  horizontal: 'Horizontal · 1200 × 630',
  vertical: 'Vertical · 1080 × 1920',
  placa: 'QR para placa',
}
const button = 'min-h-11 cursor-pointer rounded-lg border px-3 py-2 text-sm font-semibold disabled:cursor-default disabled:opacity-50'
const secondary = 'border-azul-medio/35 bg-white text-azul-escuro hover:bg-slate-50'
const primary = 'border-azul-escuro bg-azul-escuro text-white hover:bg-azul-medio'
type Preview = { url: string, format: Format, filename: string }

export function Artes({ kit }: { kit: Kit }) {
  return <Editor key={`${kit.id}-${kit.version}-${kit.siteVisible}`} kit={kit} />
}

function Editor({ kit }: { kit: Kit }) {
  const photos = kit.photos.slice(0, 6)
  const [cover, setCover] = useState(0)
  const [preview, setPreview] = useState<Preview>()
  const [busy, setBusy] = useState<Format | 'zip'>()
  const [error, setError] = useState('')
  const request = useRef<AbortController | null>(null)

  useEffect(() => () => request.current?.abort(), [])
  useEffect(() => () => {
    if (preview) URL.revokeObjectURL(preview.url)
  }, [preview])

  async function generate(format: Format | 'zip', index = cover) {
    request.current?.abort()
    const controller = new AbortController()
    request.current = controller
    setBusy(format)
    setError('')
    if (format !== 'zip') setPreview(undefined)
    try {
      const { prepare } = await import('./arte-canvas')
      const file = await prepare(kit, index, format, controller.signal)
      if (controller.signal.aborted) return
      const url = URL.createObjectURL(file)
      const prefix = `previa-${kit.code.replace(/[^a-z0-9_-]/gi, '-')}`
      if (format === 'zip') {
        const link = document.createElement('a')
        link.href = url
        link.download = `${prefix}.zip`
        link.click()
        window.setTimeout(() => URL.revokeObjectURL(url), 30_000)
      } else {
        const name = format === 'placa' ? 'placa.png' : `${format}-foto-${index + 1}.jpg`
        setPreview({ format, url, filename: `${prefix}-${name}` })
      }
    } catch (cause) {
      if (!controller.signal.aborted) {
        setError(cause instanceof Error && cause.name === 'Error'
          ? cause.message : 'Não foi possível gerar o material. Atualize a carteira e tente novamente.')
      }
    } finally {
      if (!controller.signal.aborted) setBusy(undefined)
    }
  }

  return (
    <section className="min-w-0 space-y-3 border-t border-cinza-200 pt-4 text-sm">
      <h3 className="text-lg font-bold text-azul-escuro">Artes e QR para placa</h3>
      {photos.length > 1 && (
        <fieldset disabled={!!busy} className="flex flex-wrap gap-2">
          <legend className="mb-2 font-semibold text-azul-escuro">Foto da capa</legend>
          {photos.map((url, index) => (
            <button type="button" key={url} aria-pressed={cover === index} aria-label={`Foto ${index + 1}`}
              className={cn(button, 'min-w-11', cover === index ? primary : secondary)}
              onClick={() => {
                setCover(index)
                if (preview && preview.format !== 'placa' && index !== cover) void generate(preview.format, index)
              }}>
              {index + 1}
            </button>
          ))}
        </fieldset>
      )}
      {!photos.length && <p className="text-slate-600">Sem foto disponível para as artes. O QR pode ser gerado separadamente.</p>}
      {!kit.siteVisible && (
        <p className="rounded-lg bg-amber-50 p-3 text-amber-900">
          O imóvel está fora do site. O QR e os links são para uso futuro e ainda não abrem a ficha.
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        {(Object.keys(layouts) as Format[]).map(format => (photos.length > 0 || format === 'placa') && (
          <button type="button" key={format} disabled={!!busy} aria-pressed={preview?.format === format}
            className={cn(button, preview?.format === format ? primary : secondary)}
            onClick={() => void generate(format)}>
            {layouts[format]}
          </button>
        ))}
      </div>
      {busy && <p role="status" className="text-slate-600">{busy === 'zip' ? 'Preparando o arquivo ZIP…' : 'Gerando a prévia…'}</p>}
      {error && <p role="alert" className="text-vermelho">{error}</p>}
      {preview && (
        <figure className="space-y-3 rounded-lg bg-slate-50 p-3">
          {/* A imagem é um blob privado do navegador. O otimizador do servidor não pode acessá-la. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={preview.url} alt={`${layouts[preview.format]} • ${kit.title}`}
            className="mx-auto max-h-[65vh] max-w-full object-contain" />
          <figcaption className="flex flex-wrap items-center justify-center gap-2">
            <a download={preview.filename} href={preview.url} className={cn(button, primary, 'inline-flex items-center')}>
              {preview.format === 'placa' ? 'Baixar QR em PNG' : 'Baixar arte em JPG'}
            </a>
            <button type="button" className={cn(button, secondary)} onClick={() => setPreview(undefined)}>
              Fechar prévia
            </button>
          </figcaption>
        </figure>
      )}
      <div className="flex flex-wrap items-center gap-3 border-t border-cinza-200 pt-3">
        <button type="button" className={cn(button, primary)} disabled={!!busy} onClick={() => void generate('zip')}>
          Baixar kit em ZIP
        </button>
        <p className="min-w-0 flex-1 basis-52 text-slate-600">
          {photos.length > 0 && `${photos.length} ${photos.length === 1 ? 'foto' : 'fotos'}, duas artes, `}
          QR, legendas e links. Prévia privada, sem publicação.
        </p>
      </div>
    </section>
  )
}
