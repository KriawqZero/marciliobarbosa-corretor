import { PROPERTY_TYPE_LABEL } from '@/lib/constants'
import type { PropertyFilter } from '@/types'
import { LeadRequest } from './lead-request'

// Só os filtros estruturados são sugeridos na mensagem editável. O campo de
// busca livre pode conter dados pessoais e fica fora do formulário.
export function SearchRequest({ filter, unavailable = false }: { filter: PropertyFilter; unavailable?: boolean }) {
  const type = typeof filter.type === 'string' && Object.hasOwn(PROPERTY_TYPE_LABEL, filter.type)
    ? PROPERTY_TYPE_LABEL[filter.type].toLowerCase() : 'imóvel'
  const purpose = filter.purpose === 'aluguel' ? ' para alugar' : filter.purpose === 'venda' ? ' à venda' : ''
  const city = filter.citySlug === 'ladario' ? ' em Ladário' : filter.citySlug === 'corumba' ? ' em Corumbá' : ''
  const rooms = filter.bedrooms && Number.isInteger(filter.bedrooms) && filter.bedrooms > 0 && filter.bedrooms <= 20
    ? `, com ${filter.bedrooms} ${filter.bedrooms === 1 ? 'quarto' : 'quartos'} ou mais` : ''
  const criteria = type !== 'imóvel' || purpose || city || rooms ? `Procuro ${type}${purpose}${city}${rooms}.` : ''

  return <LeadRequest context={unavailable ? 'unavailable' : 'search'} criteria={criteria} key={criteria} />
}
