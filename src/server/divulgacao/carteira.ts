import 'server-only'
import type { Prisma } from '@/generated/prisma/client'
import { BROKER_SIGNATURE, BROKER_PHONE_DISPLAY } from '@/lib/constants'
import { SITE_URL } from '@/lib/metadata'
import { channels, portals, propertyLabel, type Channel, type Kit, type Listing, type Portal, type Preview } from '@/lib/divulgacao'
import { formatPrice, isRealNeighborhood } from '@/lib/format'
import { requirePrisma } from '@/lib/prisma'
import { finalPhoto } from './fotos'
import { portalIssues } from './portais'
import { digest, gallery, version, type Property } from './versao'

const includes = {
  targets: true,
  events: { orderBy: { createdAt: 'desc' }, take: 30, select: { label: true, createdAt: true } },
} satisfies Prisma.PromotionInclude
type Promotion = Prisma.PromotionGetPayload<{ include: typeof includes }>
export const isPortal = (name: unknown): name is Portal => portals.some(key => name === key)
export const isChannel = (name: unknown): name is Channel => typeof name === 'string' && Object.hasOwn(channels, name)
const keys = Object.keys(channels) as Channel[]
function mapKeys<K extends string, T>(keys: readonly K[], value: (k: K) => T) {
  return Object.fromEntries(keys.map(k => [k, value(k)])) as Record<K, T>
}
export const day = 86_400_000

function candidates(p: Property, hidden: string[]) {
  const excluded = new Set([...hidden, ...p.images.filter(i => i.hidden).map(i => i.src)])
  return [...new Set([p.coverImageUrl, ...p.images.map(i => i.src)])]
    .filter(src => finalPhoto(src, p.id) && !excluded.has(src))
}

function materials(p: Property, code: string, approval?: Promotion): Kit & { photoOptions: string[] } {
  const { id, title, neighborhood, type, purpose, price, bedrooms, bathrooms, parkingSpaces, siteVisible } = p
  const builtArea = p.hideArea ? null : p.builtArea
  const totalArea = p.hideArea ? 0 : p.totalArea
  const city = p.city === 'corumba' ? 'Corumbá' : 'Ladário'
  const financing = approval?.financing === 'sim' || approval?.financing === 'nao' ? approval.financing : 'desconhecido'
  const photoOptions = candidates(p, approval?.hiddenPhotos || [])
  const photos = approval?.selectedPhotos.length
    ? approval.selectedPhotos.filter(src => photoOptions.includes(src))
    : photoOptions.slice(0, 6)
  const location = isRealNeighborhood(neighborhood) ? neighborhood + ', ' + city : city
  const heading = propertyLabel(p) + (purpose === 'venda' ? ' à venda' : ' para alugar') + ' · ' + location + ' (MS)'
  const amount = formatPrice(price) + (purpose === 'aluguel' ? '/mês' : '')
  const count = (n: number | null, name: string) => n && n > 0 && n + ' ' + name + (n === 1 ? '' : 's')
  const facts = [totalArea > 1 && totalArea.toLocaleString('pt-BR') + ' m² de área total',
    builtArea && builtArea > 1 && builtArea.toLocaleString('pt-BR') + ' m² de área construída',
    count(bedrooms, 'quarto'), count(bathrooms, 'banheiro'), count(parkingSpaces, 'vaga')].filter(Boolean).join(' · ')
  const terms = purpose === 'venda' && financing !== 'desconhecido'
    ? financing === 'sim' ? 'Aceita financiamento sujeito a análise.' : 'Não aceita financiamento.' : ''
  const summary = approval?.approvedForRelease && approval.approvedVersion === version(p) ? approval.releaseSummary : null
  const description = (summary ? [summary, amount] : [heading, amount, facts, terms]).filter(Boolean).join('\n')
  const signature = BROKER_SIGNATURE
  const captions = mapKeys(keys, channel => {
    if (isPortal(channel)) return [description, signature].join('\n')
    const invitation = {
      grupo: 'Quer conhecer o imóvel? Consulte a ficha ou ligue para ' + BROKER_PHONE_DISPLAY + '.',
      facebook: 'Veja as fotos e fale comigo para combinar uma visita.',
      instagram: 'Para saber mais, informe a referência ' + code + ' ao entrar em contato.',
      google: 'Consulte os detalhes e a disponibilidade na ficha do imóvel.',
      whatsapp: 'Quer visitar? Fale comigo.',
      placa: 'Aponte a câmera para ver a ficha.',
      indicacao: 'Conhece alguém procurando na região? Encaminhe a ficha com as fotos.',
    }[channel]
    return [channel === 'placa' ? heading + '\n' + amount : description, invitation, signature + ' · ' + code].join('\n\n')
  })
  return { id, code, version: version(p), title, city, neighborhood, type, purpose, price, totalArea, builtArea,
    bedrooms, bathrooms, parkingSpaces, siteVisible, photoOptions, photos, captions, financing, cep: approval?.cep || '',
    usefulArea: p.hideArea ? null : approval?.usefulArea ?? null,
    links: mapKeys(keys, key => SITE_URL + '/imovel/' + encodeURIComponent(p.slug) + '?ref=' + key),
  }
}

function checks(p: Property, kit: Kit, promotion?: Promotion) {
  const blockers: string[] = []
  const warnings: string[] = []
  const { code } = kit
  const details = [p.title, p.priceSuffix, p.priceNote, p.shortDescription, p.longDescription,
    p.tags.join(', '), p.whatsappMessage, p.slug].filter(Boolean).join('\n\n')
  if (!p.title.trim() || !isRealNeighborhood(p.neighborhood) || p.city !== p.citySlug || !/^[a-z0-9_-]+$/i.test(p.slug))
    blockers.push('Confira título, cidade, bairro e endereço da ficha.')
  if (p.price <= 0) blockers.push('Informe o preço em reais.')
  if (p.hideArea) warnings.push('Área omitida da divulgação até reconferência das medidas.')
  if (!p.hideArea && (p.totalArea <= 1 || (p.builtArea != null && p.builtArea <= 1))) blockers.push('Confirme a área em m². Medida provisória ou ausente.')
  if ([p.bedrooms, p.bathrooms, p.parkingSpaces].some(n => n != null && n < 0)) blockers.push('Revise as quantidades de cômodos e vagas.')
  if (!kit.photos.length || [p.coverImageUrl, ...p.images.filter(i => !i.hidden).map(i => i.src)].some(src => !finalPhoto(src, p.id)))
    blockers.push('Confira a capa e a galeria. Há fotos temporárias, ausentes ou fora da pasta definitiva do imóvel.')
  if (promotion?.selectedPhotos.length && kit.photos.length !== promotion.selectedPhotos.length)
    blockers.push('Uma foto escolhida saiu da galeria. Atualize a seleção de fotos.')
  if (promotion?.hiddenPhotos.length) warnings.push('Artes, mapas ou documentos separados na revisão inicial ficaram fora da seleção.')
  const original = promotion?.initialVersion === kit.version
  if (promotion?.initialNote && !promotion.approvedForRelease) warnings.push('Levantamento de 19/12/2026 · ' + promotion.initialNote)
  if (promotion?.initialSlug && promotion.initialSlug !== p.slug) warnings.push('Confira os links antigos com o endereço /imovel/' + promotion.initialSlug)
  const values = Array.from(details.matchAll(/R\$\s*(\d[\d.]*(?:,\d+)?)(?:\s*(milh[ãõ]o|milhões|mil)\b)?/gi),
    m => Number(m[1].replace(/\./g, '').replace(',', '.')) * (!m[2] ? 1 : m[2].toLowerCase() === 'mil' ? 1000 : 1000000))
  if (values.some(n => Math.abs(n - p.price) > 0.01) || (original && ['MB16','MB19','MB29','MB36','MB37'].includes(code)))
    blockers.push('Foi encontrado outro valor no material. Confira o preço, o texto e as condições de pagamento.')
  if (original && code === 'MB18') blockers.push('Há divergência sobre o financiamento. Confira a ficha, o link e as condições.')
  if (kit.photos.length < 3) warnings.push('Há menos de três fotos definitivas disponíveis para a peça.')
  if (p.type === 'comercial') warnings.push('Confirme se a oferta inclui o prédio, o ponto ou a operação comercial.')
  if (!p.siteVisible) warnings.push('Rascunho privado. A simulação não libera o link no site.')
  return { details, blockers, warnings }
}

export function targetVersion(kit: Kit, channel: Channel) {
  return digest([kit.version, kit.captions[channel], kit.links[channel], kit.code, kit.photos,
    isPortal(channel) ? [kit.cep, kit.usefulArea, kit.financing] : null])
}

function listing(p: Property, promotion: Promotion | undefined, now: number): Listing {
  const kit = materials(p, promotion?.code || 'MB' + digest(p.id).slice(0, 12).toUpperCase(), promotion)
  const audit = checks(p, kit, promotion)
  const selected = promotion?.channels.filter(isChannel) || []
  const issues = mapKeys(portals, portal => portalIssues(portal, kit))
  const expiry = promotion?.expiresAt?.getTime()
  const state = p.status !== 'disponivel' ? 'indisponivel' : promotion?.paused ? 'pausado'
    : audit.blockers.length ? 'bloqueado' : !expiry || promotion?.approvedVersion !== kit.version ? 'revisar'
    : expiry <= now ? 'expirado' : 'aprovado'
  const approvedForRelease = state === 'aprovado' && !!promotion?.approvedForRelease
  const tasks: Listing['tasks'] = []
  for (const channel of keys) {
    const target = promotion?.targets.find(t => t.channel === channel)
    const published = !!target?.publishedVersion
    const existing = published || target?.simulatedVersion || target?.externalUrl
    const active = state === 'aprovado' && selected.includes(channel) && (!isPortal(channel) || issues[channel].length === 0) &&
      (!published || (approvedForRelease && kit.siteVisible))
    if (!active && !existing) continue
    const action = !active ? 'retirar' : !existing || (channel === 'facebook' && approvedForRelease && !published) ? 'incluir'
      : (target?.publishedVersion || target?.simulatedVersion) === targetVersion(kit, channel) ? 'manter' : 'atualizar'
    tasks.push({ channel, action, externalUrl: target?.externalUrl ?? null, published })
  }
  return { ...kit, ...audit, status: p.status, selected, portalIssues: issues, state, tasks,
    approvedForRelease, releaseSummary: approvedForRelease ? promotion?.releaseSummary ?? null : null,
    reminder: state === 'aprovado' && !!expiry && expiry - now <= 7 * day,
    expiresAt: promotion?.expiresAt?.toISOString() ?? null, approvedAt: promotion?.approvedAt?.toISOString() ?? null,
    revision: promotion?.revision ?? 0,
    history: promotion?.events.map(e => ({ label: e.label, createdAt: e.createdAt.toISOString() })) || [],
  }
}

// A carteira inteira é pequena. Uma leitura consistente evita misturar versões em um lote.
export async function snapshot(tx: Prisma.TransactionClient, role: string): Promise<Preview> {
  const properties = await tx.property.findMany({ include: gallery, orderBy: { id: 'asc' } })
  const saved = await tx.promotion.findMany({ include: includes, orderBy: { code: 'asc' } })
  const byId = new Map(saved.map(row => [row.propertyId, row]))
  const now = Date.now()
  const items = properties.map(p => listing(p, byId.get(p.id), now)).sort((a, b) => a.code.localeCompare(b.code))
  if (new Set(items.map(i => i.code)).size !== items.length) throw new Error('Código duplicado')
  const removals: Preview['removals'] = []
  const ids = new Set(items.map(i => i.id))
  for (const row of saved) {
    if (ids.has(row.propertyId)) continue
    for (const { channel, externalUrl, simulatedVersion, publishedVersion } of row.targets) {
      if (isChannel(channel) && !isPortal(channel) && (externalUrl || simulatedVersion || publishedVersion))
        removals.push({ id: row.propertyId, code: row.code, channel, externalUrl, published: !!publishedVersion, revision: row.revision })
    }
  }
  const feeds = mapKeys(portals, portal => {
    const blocked: string[] = []
    const before = new Map<string, string>()
    for (const row of saved) {
      const last = row.targets.find(t => t.channel === portal)?.simulatedVersion
      if (last) before.set(row.code, last)
    }
    const after = new Map<string, string>()
    for (const item of items) {
      if (!item.selected.includes(portal)) continue
      if (item.state !== 'aprovado') blocked.push(item.code + ' · sem aprovação vigente')
      else if (item.portalIssues[portal].length) blocked.push(item.code + ' · ' + item.portalIssues[portal].join(' '))
      else after.set(item.code, targetVersion(item, portal))
    }
    const codes = [...after.keys()]
    return { codes, blocked, added: codes.filter(c => !before.has(c)),
      changed: codes.filter(c => before.has(c) && before.get(c) !== after.get(c)),
      removed: [...before.keys()].filter(c => !after.has(c)),
      stamp: digest([portal, [...before], [...after], blocked]) }
  })
  return { items, role, feeds, removals }
}

export function readPreview(role: string) {
  return requirePrisma().$transaction(tx => snapshot(tx, role), { isolationLevel: 'RepeatableRead' })
}

export function privatePreview(preview: Preview) {
  return { ...preview, items: preview.items.map(item => {
    const photoOptions = item.photoOptions.map((_, index) =>
      '/api/gestao/divulgacao/foto?' + new URLSearchParams({ id: item.id, version: item.version, index: String(index) }))
    return { ...item, photoOptions, photos: item.photos.map(src => photoOptions[item.photoOptions.indexOf(src)]) }
  }) }
}

export async function singlePhoto(id: string, hash: string, index: number) {
  const db = requirePrisma()
  const [p, promotion] = await db.$transaction([
    db.property.findUnique({ where: { id }, include: gallery }),
    db.promotion.findUnique({ where: { propertyId: id }, select: { hiddenPhotos: true } }),
  ])
  if (p && version(p) === hash) return candidates(p, promotion?.hiddenPhotos || [])[index]
}
