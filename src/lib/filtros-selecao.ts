import { CITIES } from './constants'
import { dedupeNeighborhoods, isRealNeighborhood, matchExistingNeighborhood } from './format'
import { getLeadSource } from './lead-source'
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
