import { body, failure, json, limit } from '@/server/leads/http'
import { suggestions } from '@/server/leads/qualification'
import { released } from '@/server/leads/desk'
import { receive, validate } from '@/server/leads/intake'
import { emailAlerts, notifySafely } from '@/server/leads/notify'
import { requireSession } from '@/server/leads/session'
import { after, NextResponse } from 'next/server';
import { env } from 'process';

import { requirePrisma } from '@/lib/prisma';
import { LeadChannel } from '@/generated/prisma/enums';

function isAuthorized(req: Request): boolean {
  const authHeader = req.headers.get('Authorization');
  if (!authHeader?.startsWith('Bearer ')) return false;
  const token = authHeader.slice('Bearer '.length);
  return token === env.API_PASSWORD;
}

function isValidEnumValue<T extends Record<string, string>>(
  enumObject: T,
  value: unknown
): value is T[keyof T] {
  return typeof value === 'string' && Object.values(enumObject).includes(value);
}

export async function GET(req: Request) {
  try {
    if (!isAuthorized(req)) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const prisma = requirePrisma();

    const url = new URL(req.url);
    const page = Math.max(Number(url.searchParams.get('page') || '1'), 1);
    const limit = Math.min(Math.max(Number(url.searchParams.get('limit') || '20'), 1), 100);
    const channel = url.searchParams.get('channel');
    const propertyId = url.searchParams.get('propertyId');
    const search = url.searchParams.get('search');

    const where: Record<string, unknown> = { test: false, AND: [released] };
    if (isValidEnumValue(LeadChannel, channel)) {
      where.channel = channel;
    }
    if (propertyId) {
      where.propertyId = propertyId;
    }
    if (search?.trim()) {
      where.OR = [
        { name: { contains: search, mode: 'insensitive' } },
        { email: { contains: search, mode: 'insensitive' } },
        { phone: { contains: search, mode: 'insensitive' } },
        { message: { contains: search, mode: 'insensitive' } },
      ];
    }

    const [total, leads] = await Promise.all([
      prisma.lead.count({ where }),
      prisma.lead.findMany({
        where,
        select: {
          id: true, name: true, email: true, phone: true, message: true,
          channel: true, propertyId: true, createdAt: true,
          property: {
            select: {
              id: true,
              slug: true,
              title: true,
            },
          },
        },
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
      }),
    ]);

    const pages = Math.ceil(total / limit);
    return json({
      total,
      page,
      limit,
      pages,
      hasPrev: page > 1,
      hasNext: page < pages,
      leads,
    });
  } catch (error) {
    return failure(error)
  }
}

export async function POST(req: Request) {
  try {
    const test = new URL(req.url).searchParams.get('teste') === '1'
    if (test) await requireSession(true)
    limit(req, 'lead', 30)
    const input = validate(await body(req, test))
    limit(req, 'contato', 8, input.phone || input.email || undefined)
    const result = await receive(input, test)
    if (!test && result.created && emailAlerts()) after(notifySafely)
    // Falha na sugestão não invalida o pedido que já foi recebido.
    const matches = !test && input.intent !== 'anunciar' && input.qualification
      ? await suggestions(input.qualification, input.source).catch(() => []) : undefined
    return json({ protocol: result.protocol, ...(matches && { matches }) }, result.created ? 201 : 200)
  } catch (error) { return failure(error) }
}
