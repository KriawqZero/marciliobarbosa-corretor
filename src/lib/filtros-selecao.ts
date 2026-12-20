import { CITIES } from './constants'
import { dedupeNeighborhoods, formatPrice, isRealNeighborhood, matchExistingNeighborhood } from './format'
import { getLeadSource } from './lead-source'
import { cities, kinds, type Qualification } from './qualificacao'
import { slugify } from './utils'

type SelectionItem = { city: string; neighborhood: string; price: number }
type SearchParams = Record<string, string | string[] | undefined>

function first(value: SearchParams[string]) {
  return (Array.isArray(value) ? value[0] : value)?.trim() ?? ''
}

// Aceita reais inteiros, com ou sem pontos de milhar.
export const pricePattern = '[1-9][0-9]{0,8}|[1-9][0-9]{0,2}(?:\\.[0-9]{3}){1,2}'
const validPrice = new RegExp(`^(?:${pricePattern})$`)

// Filtrar somente o resultado público já autorizado. Um bairro que saiu da
// seleção precisa retornar zero, sem sugerir outra região no link antigo.
export function filterSelection<T extends SelectionItem>(items: T[], params: SearchParams) {
  const source = getLeadSource(params.ref, params.utm_source) ?? 'site'
  const cityParam = first(params.cidade)
  const districtParam = first(params.bairro)
  const maxParam = first(params.ate)
  const cityKey = slugify(cityParam)
  const districtKey = slugify(districtParam)
  const city = CITIES.find(name => slugify(name) === cityKey)
  const districts = dedupeNeighborhoods(items
    .filter(item => slugify(item.neighborhood) !== slugify(item.city))
    .map(item => item.neighborhood)).filter(name => slugify(name))
  const district = districts.find(name => slugify(name) === districtKey)
  const maxPrice = validPrice.test(maxParam) ? Number(maxParam.replaceAll('.', '')) : undefined
  const invalid = Boolean((cityParam && !city) || (districtParam && !district) || (maxParam && !maxPrice))
  const matches = invalid ? [] : items.filter(item =>
    (!city || item.city === city) &&
    (!maxPrice || item.price <= maxPrice) &&
    (!district || (isRealNeighborhood(item.neighborhood) &&
      matchExistingNeighborhood(item.neighborhood, districts) === district)))

  // Não copiar identificadores de clique nem parâmetros livres para outros canais.
  const filters = new URLSearchParams()
  if (city) filters.set('cidade', slugify(city))
  if (district) filters.set('bairro', slugify(district))
  if (maxPrice) filters.set('ate', String(maxPrice))
  return { source, city, district, districts, maxPrice, invalid, matches, filters }
}

export type SearchPreferences = Pick<Qualification, 'city' | 'kind' | 'budget'> & {
  criteria?: string
  maxPrice?: number
  districtCodes?: string[]
}

// Evita levar números com tamanho de telefone para o atendimento.
const normalizedPrice = /^[1-9]\d{0,6}$/
function validDistrictSlug(slug: string) {
  return /^[a-z0-9-]{1,80}$/.test(slug) && slug.replace(/\D/g, '').length < 8
}

export function selectionHelpHref(selection: ReturnType<typeof filterSelection>, kind?: string) {
  const params = new URLSearchParams({ ref: selection.source })
  if (kind && Object.hasOwn(kinds, kind)) params.set('tipo', kind)
  const { city, district, maxPrice } = selection
  if (city) params.set('cidade', slugify(city))
  if (district && validDistrictSlug(slugify(district))) params.set('bairro', slugify(district))
  if (maxPrice && normalizedPrice.test(String(maxPrice))) params.set('ate', String(maxPrice))
  return '/atendimento?' + params
}

// Reconstruir apenas preferências editáveis de valores conhecidos. Nunca
// preencher uma mensagem com texto recebido diretamente pela URL.
export function searchPreferences(params: SearchParams, items: (SelectionItem & { code: string; type: string })[]): SearchPreferences {
  const preferences: SearchPreferences = {}
  const criteria: string[] = []
  if (typeof params.cidade === 'string' && Object.hasOwn(cities, params.cidade)) {
    preferences.city = params.cidade as keyof typeof cities
  }
  if (typeof params.tipo === 'string' && Object.hasOwn(kinds, params.tipo)) {
    preferences.kind = params.tipo as keyof typeof kinds
  }
  if (typeof params.bairro === 'string' && validDistrictSlug(params.bairro)) {
    const options = items.filter(item => !preferences.kind || item.type === preferences.kind)
    const { district, matches } = filterSelection(options, { bairro: params.bairro })
    if (district) {
      criteria.push('Tenho interesse no bairro ' + district + '.')
      preferences.districtCodes = matches.map(item => item.code)
    }
  }
  if (typeof params.ate === 'string' && normalizedPrice.test(params.ate)) {
    // As outras faixas de qualificação introduziriam um mínimo não informado.
    if (params.ate === '150000') preferences.budget = 'ate150'
    else {
      preferences.maxPrice = Number(params.ate)
      criteria.push('Meu limite é ' + formatPrice(preferences.maxPrice) + '.')
    }
  }
  if (criteria.length) preferences.criteria = criteria.join(' ')
  return preferences
}
