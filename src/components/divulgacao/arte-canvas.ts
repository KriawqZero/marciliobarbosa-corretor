import { BROKER_CRECI, BROKER_NAME, BROKER_PHONE_DISPLAY } from '@/lib/constants'
import { channels, propertyLabel, type Channel, type Kit } from '@/lib/divulgacao'
import { cleanNeighborhoodName, formatArea, formatPrice, isRealNeighborhood } from '@/lib/format'

export type Format = 'horizontal' | 'vertical' | 'placa'
type Context = CanvasRenderingContext2D

const navy = '#102c49'
const gold = '#c9973b'
const ivory = '#faf8f2'
const sizes = { horizontal: [1200, 630], vertical: [1080, 1920], placa: [1200, 1200] }

async function photo(url: string, signal: AbortSignal) {
  const source = new URL(url, location.origin)
  if (source.origin !== location.origin || source.protocol !== location.protocol ||
      source.pathname !== '/api/gestao/divulgacao/foto') {
    throw new Error('Origem da foto inválida.')
  }
  const response = await fetch(source, {
    mode: 'same-origin', credentials: 'same-origin', cache: 'no-store', redirect: 'error', signal,
  })
  if (!response.ok || response.headers.get('content-type')?.split(';')[0] !== 'image/jpeg') {
    throw new Error('Foto indisponível. Atualize a carteira e confira sua sessão.')
  }
  return response.blob()
}

function label(ctx: Context, text: string, x: number, y: number, width: number,
  size: number, color: string, heading = false) {
  const styles = getComputedStyle(document.body)
  const font = heading ? styles.getPropertyValue('--font-heading') || 'Georgia, serif' : styles.fontFamily
  ctx.fillStyle = color
  ctx.font = `600 ${size}px ${font}`
  const length = ctx.measureText(text).width
  if (length > width) ctx.font = `600 ${Math.floor(size * width / length)}px ${font}`
  ctx.fillText(text, x, y, width)
}

function header(ctx: Context, logo: HTMLImageElement | null, kit: Kit, height: number, scale: number) {
  const width = ctx.canvas.width
  ctx.fillStyle = navy
  ctx.fillRect(0, 0, width, height)
  ctx.save()
  ctx.translate(0, height - 118 * scale)
  ctx.scale(scale, scale)
  const right = width / scale - 40
  if (logo) ctx.drawImage(logo, 40, 28, 90, 61)
  const start = logo ? 150 : 40
  const room = right - start - 190
  label(ctx, BROKER_NAME.replace(/^Corretor /, ''), start, 54, room, 34, ivory, true)
  label(ctx, `Corretor de imóveis  ·  ${BROKER_CRECI}`, start, 85, room, 21, '#f5e6c8')
  ctx.textAlign = 'right'
  label(ctx, 'PRÉVIA', right, 51, 130, 19, '#f5e6c8')
  label(ctx, kit.code, right, 82, 172, 20, ivory)
  ctx.restore()
}

function facts(kit: Kit) {
  const info: string[] = []
  if (kit.totalArea > 1) info.push(`${formatArea(kit.totalArea)} de área total`)
  else if (kit.builtArea && kit.builtArea > 1) info.push(`${formatArea(kit.builtArea)} de área construída`)
  for (const [value, name] of [
    [kit.bedrooms, 'quarto'], [kit.bathrooms, 'banheiro'], [kit.parkingSpaces, 'vaga'],
  ] as const) {
    if (value && value > 0) info.push(`${value} ${name}${value === 1 ? '' : 's'}`)
  }
  return info.slice(0, 3).join('   ·   ')
}

function details(ctx: Context, kit: Kit, width: number) {
  const neighborhood = isRealNeighborhood(kit.neighborhood) ? cleanNeighborhoodName(kit.neighborhood) : ''
  const purpose = kit.purpose === 'venda' ? 'À VENDA' : 'PARA ALUGAR'
  const price = kit.price > 0 ? formatPrice(kit.price) + (kit.purpose === 'aluguel' ? '/mês' : '') : 'Valor sob consulta'
  ctx.fillStyle = gold
  ctx.fillRect(0, 16, 44, 4)
  label(ctx, purpose, 60, 26, width - 60, 22, '#845b16')
  label(ctx, propertyLabel(kit), 0, 100, width, 60, navy, true)
  label(ctx, [neighborhood, kit.city].filter(Boolean).join(' • '), 0, 149, width, 29, navy)
  label(ctx, facts(kit), 0, 203, width, 22, '#365673')
  ctx.fillStyle = '#dcd0b9'
  ctx.fillRect(0, 239, width, 2)
  label(ctx, price, 0, 322, width, 56, navy, true)
  label(ctx, `Contato   ${BROKER_PHONE_DISPLAY}`, 0, 378, width, 26, navy)
}

function card(ctx: Context, kit: Kit, image: ImageBitmap, top: number, vertical: boolean) {
  const { width, height } = ctx.canvas
  const ratio = image.width / image.height
  const w = vertical ? width : Math.round(Math.min(690, Math.max(335, (height - top) * ratio)))
  const h = vertical ? Math.round(Math.max(650, Math.min(910, width / ratio))) : height - top
  // Mantém a proporção e limita o corte mesmo em fotos estreitas e panorâmicas.
  const fit = Math.min(w / image.width, h / image.height)
  const zoom = Math.min(Math.max(w / image.width, h / image.height), fit * 1.12)
  const dw = image.width * zoom
  const dh = image.height * zoom
  ctx.save()
  ctx.beginPath()
  ctx.rect(0, top, w, h)
  ctx.clip()
  ctx.fillStyle = '#0b2239'
  ctx.fillRect(0, top, w, h)
  ctx.drawImage(image, (w - dw) / 2, top + (h - dh) / 2, dw, dh)
  ctx.restore()

  const scale = vertical ? 1.62 : 1
  const padding = vertical ? 72 : 42
  const left = vertical ? 0 : w
  const space = height - top - (vertical ? h : 0)
  ctx.translate(left + padding, height - space + (space - 390 * scale) * (vertical ? 0.32 : 0.5))
  ctx.scale(scale, scale)
  details(ctx, kit, (width - left - padding * 2) / scale)
}

async function sign(ctx: Context, kit: Kit) {
  const { default: QRCode } = await import('qrcode')
  const qr = document.createElement('canvas')
  await QRCode.toCanvas(qr, kit.links.placa, { width: 810, margin: 4, errorCorrectionLevel: 'M' })
  ctx.drawImage(qr, 195, 188)
  ctx.textAlign = 'center'
  const message = kit.siteVisible ? 'Aponte a câmera para ver o imóvel' : 'Link futuro • imóvel fora do site'
  label(ctx, message, 600, 1070, 1080, 54, navy, true)
  label(ctx, `${kit.city}   ·   ${BROKER_PHONE_DISPLAY}`, 600, 1140, 1080, 36, navy)
}

async function render(kit: Kit, format: Format, logo: HTMLImageElement | null, cover?: ImageBitmap) {
  const canvas = document.createElement('canvas')
  const [width, height] = sizes[format]
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Não foi possível criar a imagem neste navegador.')
  const top = format === 'vertical' ? 264 : format === 'placa' ? 160 : 118
  ctx.fillStyle = format === 'placa' ? '#fff' : ivory
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  header(ctx, logo, kit, top, format === 'vertical' ? 1.55 : format === 'placa' ? 1.25 : 1)
  if (format === 'placa') await sign(ctx, kit)
  else if (cover) card(ctx, kit, cover, top, format === 'vertical')
  else throw new Error('Escolha uma foto disponível para a arte.')
  const type = format === 'placa' ? 'image/png' : 'image/jpeg'
  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(file => {
      canvas.width = 0
      if (file) resolve(file)
      else reject(new Error('Não foi possível salvar esta prévia.'))
    }, type, 0.94)
  })
}

function captions(kit: Kit) {
  const texts = (Object.keys(channels) as Channel[]).map(channel => {
    const text = kit.captions[channel]
    const link = kit.links[channel]
    return [channels[channel], text, !text.includes(link) && link].filter(Boolean).join('\n')
  })
  const warning = kit.siteVisible ? '' : 'O imóvel ainda está fora do site. Os links e o QR são para uso futuro.'
  return [`PRÉVIA PRIVADA • ${kit.code} • ${kit.title}`, warning, ...texts].filter(Boolean).join('\n\n')
}

export async function prepare(kit: Kit, index: number, format: Format | 'zip', signal: AbortSignal) {
  const logo = new Image()
  logo.src = '/LogoMarcilioBarbosaCorretor/SmboloFundoTransparente.svg'
  const [brand] = await Promise.all([logo.decode().then(() => logo, () => null), document.fonts.ready])
  signal.throwIfAborted()
  if (format === 'placa') return render(kit, format, brand)

  const photos = kit.photos.slice(0, 6)
  const selected = photos[index] ? await photo(photos[index], signal) : null
  const cover = selected ? await createImageBitmap(selected) : undefined
  try {
    if (format !== 'zip') return await render(kit, format, brand, cover)
    const { strToU8, zipSync } = await import('fflate')
    const files: Record<string, Uint8Array> = { 'legendas-e-links.txt': strToU8(captions(kit)) }
    for (const layout of ['horizontal', 'vertical', 'placa'] as const) {
      if (!cover && layout !== 'placa') continue
      signal.throwIfAborted()
      const file = await render(kit, layout, brand, cover)
      files[`previa-${layout}.${layout === 'placa' ? 'png' : 'jpg'}`] = new Uint8Array(await file.arrayBuffer())
    }
    // O endpoint entrega JPEGs já orientados, dimensionados e sem metadados.
    for (const [i, url] of photos.entries()) {
      const file = i === index && selected ? selected : await photo(url, signal)
      files[`fotos/${i + 1}.jpg`] = new Uint8Array(await file.arrayBuffer())
    }
    signal.throwIfAborted()
    return new Blob([zipSync(files, { level: 0 })], { type: 'application/zip' })
  } finally {
    cover?.close()
  }
}
