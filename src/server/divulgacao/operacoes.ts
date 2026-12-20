import 'server-only'
import type { Prisma } from '@/generated/prisma/client'
import { channels, type Channel, type Listing, type Portal, type Preview } from '@/lib/divulgacao'
import { requirePrisma } from '@/lib/prisma'
import { RequestError } from '@/server/leads/http'
import { requireSession } from '@/server/leads/session'
import { day, isChannel, isPortal, readPreview, snapshot, targetVersion } from './carteira'
import { verifyPhotos } from './fotos'
import { portalXml } from './portais'

type Data = Record<string, unknown>
type Actor = { id: string, role: string }
type Tx = Prisma.TransactionClient
const conflict = () => new RequestError('A ficha ou a fila mudou. Atualize a carteira antes de continuar.', 409)

export async function authorize() {
  if (process.env.PROMOTION_DISABLED === '1') throw new RequestError('Central desativada.', 404)
  const actor = await requireSession()
  if (!['operacao', 'corretor'].includes(actor.role)) throw new RequestError('Acesso restrito à divulgação.', 403)
  return actor
}

function current(preview: Preview, data: Data) {
  const item = preview.items.find(i => i.id === data.id)
  if (!item || item.version !== data.version || item.revision !== data.revision) throw conflict()
  return item
}

function approval(item: Listing, data: Data) {
  const { days, channels: selected, financing } = data
  if (item.approvedForRelease && data.release !== true)
    throw new RequestError('Para substituir uma autorização real por uma simulação, pause a ficha primeiro.', 409)
  if (data.release === true && !item.siteVisible)
    throw new RequestError('A ficha precisa estar visível no site.')
  const cep = data.cep ?? ''
  const usefulArea = data.usefulArea ?? null
  if (item.status !== 'disponivel' || item.state === 'pausado' || item.blockers.length)
    throw new RequestError('Resolva as pendências da ficha antes de aprovar.', 422)
  if (data.checked !== true || data.authorized !== true || typeof days !== 'number' ||
      !Number.isInteger(days) || days < 1 || days > 30) throw new RequestError('Confirme as autorizações e o prazo de 1 a 30 dias.')
  if (!Array.isArray(selected) || !selected.length || !selected.every(isChannel) || new Set(selected).size !== selected.length)
    throw new RequestError('Selecione ao menos um canal válido, sem repetições.')
  if (typeof cep !== 'string' || (cep && (!/^\d{5}-?\d{3}$/.test(cep) || cep.replace('-', '') === '00000000')))
    throw new RequestError('Confira o CEP ou deixe em branco.')
  if (usefulArea !== null && (typeof usefulArea !== 'number' || !Number.isFinite(usefulArea) || usefulArea <= 0 || usefulArea > 100000000))
    throw new RequestError('Confira a área útil ou deixe em branco.')
  if (financing !== 'sim' && financing !== 'nao' && financing !== 'desconhecido') throw new RequestError('Confira o financiamento.')
  if (data.release === true && selected.every(c => c !== 'facebook' && c !== 'creci'))
    throw new RequestError('Para divulgar, selecione a Página do Facebook ou a integração do CRECI.')
  if (financing === 'sim' && /n[aã]o\s+(?:aceita\s+|[eé]\s+)?financi/i.test(item.details))
    throw new RequestError('O texto da ficha indica que não financia. Corrija a divergência.', 422)
  return { channels: selected, days, cep: cep.replace('-', ''), financing, usefulArea }
}

function reference(channel: Channel, raw: unknown) {
  const hosts = channel === 'facebook' || channel === 'grupo' ? ['facebook.com', 'fb.watch'] :
    channel === 'instagram' ? ['instagram.com'] : channel === 'google' ? ['google.com', 'google.com.br', 'g.page', 'maps.app.goo.gl'] : []
  if (raw === '' && hosts.length) return null
  if (typeof raw !== 'string' || raw.length > 500 || !URL.canParse(raw)) throw new RequestError('Endereço inválido.')
  const url = new URL(raw)
  if (url.protocol !== 'https:' || url.username || url.password || url.port || url.pathname === '/' ||
      !hosts.some(h => url.hostname === h || url.hostname.endsWith('.' + h)))
    throw new RequestError('Use um endereço HTTPS de anúncio no canal selecionado.')
  url.hash = ''
  for (const key of Array.from(url.searchParams.keys())) {
    if (!['story_fbid', 'id', 'fbid', 'v', 'q', 'cid', 'permalink_id'].includes(key)) url.searchParams.delete(key)
  }
  return url.href
}

function checkBatch(view: Preview, portal: Portal, stamp: unknown) {
  const feed = view.feeds[portal]
  if (feed.stamp !== stamp) throw conflict()
  const items = view.items.filter(i => feed.codes.includes(i.code))
  if (items.length !== feed.codes.length) throw conflict()
  return items
}

export async function xmlPreview(role: string, params: URLSearchParams) {
  const portal = params.get('portal')
  if (!isPortal(portal)) throw new RequestError('Portal inválido.')
  function select(view: Preview, key: Portal) {
    if (!params.has('id')) return checkBatch(view, key, params.get('stamp'))
    const item = view.items.find(i => i.id === params.get('id'))
    if (!item || item.version !== params.get('version')) throw conflict()
    if (item.status !== 'disponivel' || item.state === 'pausado' || item.state === 'expirado' || item.blockers.length || item.portalIssues[key].length)
      throw new RequestError('Resolva as pendências desta ficha.', 422)
    return [item]
  }
  const items = select(await readPreview(role), portal)
  if (!items.length) throw new RequestError('Download de arquivo vazio bloqueado.', 422)
  await verifyPhotos(items, portal)
  const fresh = select(await readPreview(role), portal)
  if (fresh.some((item, i) => item.revision !== items[i]?.revision)) throw conflict()
  return { portal, xml: portalXml(portal, fresh) }
}

async function log(tx: Tx, actor: Actor, propertyId: string, label: string, snapshot?: Prisma.InputJsonValue) {
  await tx.promotion.update({ where: { propertyId }, data: {
    revision: { increment: 1 }, events: { create: { actorId: actor.id, label, snapshot } },
  } })
}

async function batch(tx: Tx, actor: Actor, view: Preview, data: Data) {
  const portal = data.portal
  if (!isPortal(portal)) throw new RequestError('Selecione um portal.')
  const items = checkBatch(view, portal, data.stamp)
  const { removed, added, changed } = view.feeds[portal]
  if (!removed.length && !added.length && !changed.length) throw conflict()
  if (!items.length && data.confirmEmpty !== true) throw new RequestError('Confirme a retirada de toda a carga.', 409)
  if (items.length) portalXml(portal, items)
  for (const code of [...removed, ...added, ...changed]) {
    const { propertyId } = await tx.promotion.findUniqueOrThrow({ where: { code }, select: { propertyId: true } })
    const item = items.find(i => i.code === code)
    const simulatedVersion = item ? targetVersion(item, portal) : null
    const action = !item ? 'retirar' : added.includes(code) ? 'incluir' : 'atualizar'
    await tx.promotionTarget.upsert({
      where: { propertyId_channel: { propertyId, channel: portal } },
      create: { propertyId, channel: portal, simulatedVersion }, update: { simulatedVersion },
    })
    await log(tx, actor, propertyId, 'Simulação · ' + channels[portal] + ' · ' + action, { simulatedVersion })
  }
}

async function change(tx: Tx, actor: Actor, data: Data) {
  const view = await snapshot(tx, actor.role)
  const { action, channel } = data
  if (action === 'carga') return batch(tx, actor, view, data)
  if (action === 'confirmarBaixa') {
    if (!isChannel(channel) || isPortal(channel) || data.checked !== true) throw conflict()
    const removed = view.removals.find(t => t.id === data.id && t.channel === channel)
    const item = removed ?? current(view, data)
    const task = 'tasks' in item ? item.tasks.find(t => t.channel === channel && t.action === 'retirar') : removed
    if (!task || (!task.published && !task.externalUrl) || task.externalUrl !== data.externalUrl ||
        item.revision !== data.revision) throw conflict()
    const propertyId = item.id
    const previous = await tx.promotionTarget.delete({ where: { propertyId_channel: { propertyId, channel } } })
    return log(tx, actor, propertyId, 'Baixa conferida no canal · ' + channels[channel],
      { externalUrl: previous.externalUrl, publishedVersion: previous.publishedVersion })
  }
  if (action === 'baixa') {
    const row = view.removals.find(t => t.id === data.id && t.channel === channel)
    if (!row || row.published || row.externalUrl) throw conflict()
    await tx.promotionTarget.delete({ where: { propertyId_channel: { propertyId: row.id, channel: row.channel } } })
    return log(tx, actor, row.id, 'Baixa simulada após exclusão · ' + channels[row.channel], { externalUrl: row.externalUrl })
  }
  const item = current(view, data)
  const propertyId = item.id
  const where = { propertyId }
  await tx.promotion.upsert({ where, create: { propertyId, code: item.code }, update: {} })
  if (action === 'fotos') {
    const { indexes } = data
    if (!Array.isArray(indexes) || !indexes.length || indexes.length > 6 ||
        new Set(indexes).size !== indexes.length || !indexes.every(n => Number.isSafeInteger(n) && item.photoOptions[n]))
      throw new RequestError('Escolha de uma a seis fotos diferentes da galeria.')
    const selectedPhotos = indexes.map(n => item.photoOptions[n])
    if (JSON.stringify(selectedPhotos) === JSON.stringify(item.photos) && !item.blockers.length) return
    await tx.promotion.update({ where, data: {
      selectedPhotos, approvedForRelease: false, releaseSummary: null, approvedBy: null, approvedVersion: null, approvedAt: null, expiresAt: null,
    } })
    return log(tx, actor, propertyId, 'Fotos alteradas. Revise antes de aprovar.', { selectedPhotos, previous: item.photos })
  }
  if (action === 'aprovar') {
    const { days, ...fields } = approval(item, data)
    const live = data.release === true
    const approvedAt = new Date()
    const expiresAt = new Date(approvedAt.getTime() + days * day)
    await tx.promotion.update({ where, data: { ...fields, approvedAt, expiresAt, approvedBy: actor.id,
      approvedForRelease: live, releaseSummary: live ? item.releaseSummary : null,
      approvedVersion: item.version, paused: false } })
    return log(tx, actor, propertyId, (live ? 'Autorização de divulgação por ' : 'Aprovação para simulação por ') + days + ' dia(s) · ' + fields.channels.map(c => channels[c]).join(', '),
      { ...fields, live, approvedAt: approvedAt.toISOString(), expiresAt: expiresAt.toISOString(), version: item.version,
        authorized: true, checked: true, title: item.title, price: item.price, photos: item.photos, details: item.details,
        city: item.city, neighborhood: item.neighborhood, purpose: item.purpose, type: item.type, totalArea: item.totalArea,
        builtArea: item.builtArea, bedrooms: item.bedrooms, bathrooms: item.bathrooms, parkingSpaces: item.parkingSpaces, links: item.links })
  }
  if (action === 'pausar' || action === 'restaurar') {
    const paused = action === 'pausar'
    if (paused === (item.state === 'pausado')) throw conflict()
    await tx.promotion.update({ where, data: { paused, approvedForRelease: false, releaseSummary: null, approvedBy: null, approvedVersion: null, approvedAt: null, expiresAt: null } })
    return log(tx, actor, propertyId, paused ? 'Divulgação pausada' : 'Reaberto para revisão')
  }
  if (!isChannel(channel) || isPortal(channel)) throw new RequestError('Canal inválido.')
  const task = item.tasks.find(t => t.channel === channel)
  const key = { propertyId_channel: { propertyId, channel } }
  const liveFacebook = item.approvedForRelease && item.siteVisible && item.selected.includes('facebook') && channel === 'facebook'
  if (action === 'confirmarPublicacao') {
    if (!liveFacebook || data.checked !== true || !task || !['incluir', 'atualizar'].includes(task.action)) throw conflict()
    const externalUrl = reference(channel, data.externalUrl)
    if (!externalUrl) throw new RequestError('Informe o endereço da publicação conferida.')
    const state = { externalUrl, publishedVersion: targetVersion(item, channel), simulatedVersion: null }
    await tx.promotionTarget.upsert({ where: key, update: state, create: { propertyId, channel, ...state } })
    return log(tx, actor, propertyId, 'Publicação conferida · ' + channels[channel],
      { ...state, previous: task.externalUrl })
  }
  if (task?.published || liveFacebook)
    throw new RequestError('Uma publicação real exige conferência do corretor no canal.', 409)
  if (action === 'referencia') {
    const externalUrl = reference(channel, data.externalUrl)
    await tx.promotionTarget.upsert({ where: key, update: { externalUrl }, create: { propertyId, channel, externalUrl } })
    return log(tx, actor, propertyId, (externalUrl ? 'Referência registrada · ' : 'Referência desvinculada · ') + channels[channel],
      { previous: task?.externalUrl || null, externalUrl })
  }
  if (action !== 'simular') throw new RequestError('Ação desconhecida.')
  if (!task || task.action === 'manter' || (data.expected && task.action !== data.expected)) throw conflict()
  if (task.action === 'retirar') {
    if (task.externalUrl) throw new RequestError('Confira a retirada do anúncio no canal antes de dar baixa.', 409)
    await tx.promotionTarget.delete({ where: key })
  }
  else {
    const simulatedVersion = targetVersion(item, channel)
    await tx.promotionTarget.upsert({ where: key, update: { simulatedVersion }, create: { propertyId, channel, simulatedVersion } })
  }
  return log(tx, actor, propertyId, 'Simulação · ' + channels[channel] + ' · ' + task.action,
    { version: item.version, externalUrl: task.externalUrl })
}

export async function simulate(actor: Actor, data: Data) {
  if (['aprovar', 'pausar', 'restaurar', 'fotos', 'confirmarBaixa', 'confirmarPublicacao'].some(action => action === data.action) && actor.role !== 'corretor')
    throw new RequestError('Acesso exclusivo do corretor.', 403)
  // Rede fora da transação. A revisão e a composição do lote são conferidas novamente dentro dela.
  if (data.action === 'aprovar') {
    const item = current(await readPreview(actor.role), data)
    approval(item, data)
    await verifyPhotos([item])
  } else if (data.action === 'carga' && isPortal(data.portal)) {
    await verifyPhotos(checkBatch(await readPreview(actor.role), data.portal, data.stamp), data.portal)
  }
  try {
    await requirePrisma().$transaction(tx => change(tx, actor, data), { isolationLevel: 'Serializable', timeout: 20000 })
  } catch (error) {
    if (['P2034', 'P2002', 'P2025'].includes((error as { code?: string }).code || '')) throw conflict()
    throw error
  }
}
