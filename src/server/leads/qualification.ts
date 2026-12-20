import 'server-only'
import { budgets, cities, kinds, timeframes, type Qualification } from '@/lib/qualificacao'
import { getPublicSelection } from '@/server/divulgacao/selecao'
import { RequestError } from './http'

const invalid = () => new RequestError('Confira as preferências de busca.', 422)

function choice<T extends object>(labels: T, value: unknown) {
  if (value === undefined || value === '') return undefined
  if (typeof value !== 'string' || !Object.hasOwn(labels, value)) throw invalid()
  return value as keyof T
}

export function qualification(value: unknown): Qualification | undefined {
  if (value == null) return
  if (typeof value !== 'object' || Array.isArray(value) ||
      Object.keys(value).some(k => !['city', 'kind', 'budget', 'timeframe', 'reference'].includes(k))) throw invalid()
  const q = value as Record<string, unknown>
  const { reference } = q
  if (reference !== undefined && (typeof reference !== 'string' || !/^MB(?:\d{2}|[A-F0-9]{12})$/i.test(reference))) {
    throw new RequestError('Confira a referência do anúncio ou deixe o campo em branco.', 422)
  }
  const city = choice(cities, q.city)
  const kind = choice(kinds, q.kind)
  const budget = choice(budgets, q.budget)
  const timeframe = choice(timeframes, q.timeframe)
  if (!city && !kind && !budget && !timeframe && !reference) return
  return { ...(city && { city }), ...(kind && { kind }), ...(budget && { budget }),
    ...(timeframe && { timeframe }), ...(reference && { reference: reference.toUpperCase() }) }
}

const ranges = {
  ate150: [0, 150000], '150a300': [150000, 300000], '300a500': [300000, 500000],
  '500a800': [500000, 800000], acima800: [800001, Infinity],
}

export async function suggestions(q: Qualification | undefined, source: string) {
  if (!q || !(q.reference || q.kind || q.budget || q.city)) return []
  const items = await getPublicSelection()
  const [min, max] = q.budget ? ranges[q.budget] : [0, Infinity]
  // Nunca enviar ao formulário campos privados do cadastro ou uma ficha fora da seleção.
  return items.filter(i => q.reference ? i.code === q.reference :
    (!q.city || q.city === 'ambas' || i.city === cities[q.city]) &&
    (!q.kind || i.type === q.kind) && i.price >= min && i.price <= max)
    .slice(0, 3).map(i => ({ code: i.code, title: i.summary, price: i.price,
      href: '/imovel/' + encodeURIComponent(i.slug) + '?ref=' + encodeURIComponent(source) }))
}
