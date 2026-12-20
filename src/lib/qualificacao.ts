// Preferências declaradas de busca, sem análise de crédito ou restrição de acesso.
export const cities = { corumba: 'Corumbá', ladario: 'Ladário', ambas: 'Ambas as cidades' }
export const kinds = {
  casa: 'Casa', apartamento: 'Apartamento', terreno: 'Terreno',
  comercial: 'Imóvel comercial', rural: 'Área rural',
}
export const budgets = {
  ate150: 'Até R$ 150 mil', '150a300': 'R$ 150 a 300 mil', '300a500': 'R$ 300 a 500 mil',
  '500a800': 'R$ 500 a 800 mil', acima800: 'Acima de R$ 800 mil',
}
export const timeframes = { agora: 'Assim que possível', '90dias': 'Nos próximos 90 dias', pesquisando: 'Estou pesquisando' }

export type Qualification = {
  city?: keyof typeof cities
  kind?: keyof typeof kinds
  budget?: keyof typeof budgets
  timeframe?: keyof typeof timeframes
  reference?: string
}

export function priority(intent: string, search: Qualification | null, propertyId: string | null) {
  if (intent === 'visita') return 'Pedido de visita'
  if (intent === 'anunciar') return 'Quer anunciar'
  if (search?.timeframe === 'agora') return 'Quer conversar agora'
  if (propertyId || search?.reference) return 'Imóvel escolhido'
  if (search?.kind && search?.city && search?.budget) return 'Busca definida'
  if (search?.timeframe === 'pesquisando') return 'Em pesquisa'
  return 'Entender o pedido'
}
