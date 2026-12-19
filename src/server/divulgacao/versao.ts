import { createHash } from 'node:crypto'
import type { Prisma } from '@/generated/prisma/client'

export const gallery = { images: { orderBy: [{ sortOrder: 'asc' }, { src: 'asc' }] } } satisfies Prisma.PropertyInclude
export type Property = Prisma.PropertyGetPayload<{ include: typeof gallery }>
export const digest = (value: unknown) => createHash('sha256').update(JSON.stringify(value)).digest('hex')

// IDs das linhas de foto são recriados pelo app mesmo se a galeria não mudar.
export function version(p: Property) {
  return digest([p.id, p.slug, p.title, p.purpose, p.type, p.city, p.citySlug, p.neighborhood,
    p.price, p.priceNote, p.priceSuffix, p.shortDescription, p.longDescription, p.bedrooms,
    p.bathrooms, p.parkingSpaces, p.totalArea, p.builtArea, p.tags, p.status, p.whatsappMessage,
    p.siteVisible, p.coverImageUrl, p.images.map(i => [i.src, i.alt]),
    ...(p.hideArea || p.images.some(i => i.hidden) ? [p.hideArea, p.images.filter(i => i.hidden).map(i => i.src)] : [])])
}

export async function invalidate(tx: Prisma.TransactionClient, propertyId: string, property?: Property) {
  const approval = await tx.promotion.findUnique({ where: { propertyId } })
  if (!approval?.approvedVersion || (property && approval.approvedVersion === version(property))) return
  await tx.promotion.update({ where: { propertyId }, data: {
    approvedForRelease: false, releaseSummary: null, approvedVersion: null, approvedBy: null, approvedAt: null, expiresAt: null,
    revision: { increment: 1 },
    events: { create: { label: property ? 'Cadastro alterado. Aprovação cancelada.' : 'Imóvel excluído. Aprovação cancelada.' } },
  } })
}
