import 'server-only'
import { PrismaPg } from '@prisma/adapter-pg'
import { PrismaClient } from '@/generated/prisma/client'

// Uma instância por processo. Antes cada rota de API e o service de imóveis
// faziam o seu próprio `new PrismaClient`, e cada client abre um pool de
// conexões independente — cinco pools contra o mesmo Postgres, cada um
// segurando sockets e buffers que ninguém usava.
//
// O client é `null` quando não há DATABASE_URL para que o build (que roda sem
// acesso ao banco) não quebre. Quem consome trata a ausência explicitamente.

function createPrismaClient(): PrismaClient | null {
  const connectionString = process.env.DATABASE_URL
  if (!connectionString) return null

  return new PrismaClient({
    adapter: new PrismaPg({
      connectionString,
      // O site atende algumas dezenas de acessos por dia. Cinco conexões cobrem
      // o pico com folga; o padrão do `pg` (10) só reservaria sockets ociosos.
      max: 5,
      idleTimeoutMillis: 10_000,
      connectionTimeoutMillis: 5_000,
    }),
  })
}

const globalForPrisma = globalThis as unknown as {
  prismaClient?: PrismaClient | null
}

// Em dev o HMR reavalia o módulo a cada edição; sem o global, cada recarga
// deixaria um pool órfão para trás.
if (!('prismaClient' in globalForPrisma)) {
  globalForPrisma.prismaClient = createPrismaClient()
}

export const prisma = globalForPrisma.prismaClient ?? null

/**
 * Para route handlers, onde banco ausente é erro de configuração e não um
 * estado que valha a pena propagar por toda a assinatura.
 */
export function requirePrisma(): PrismaClient {
  if (!prisma) {
    throw new Error('DATABASE_URL não configurada')
  }
  return prisma
}
