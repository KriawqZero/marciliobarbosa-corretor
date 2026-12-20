export const leadSources = new Set([
  'facebook', 'messenger', 'marketplace', 'grupo', 'google', 'creci', 'buskaza', 'olx', 'placa',
  'indicacao', 'instagram', 'zap', 'vivareal', 'whatsapp', 'site',
  'guia-corumba', 'achelar', 'suportems', 'trateaqui', 'google-maps', 'imovelrede', 'reel',
])

// A mesma seleção vale para searchParams no servidor e URLSearchParams no navegador.
// Nunca propagar a URL, o texto livre da busca ou um identificador de pessoa.
type QueryValue = string | string[] | null | undefined

export function getLeadSource(ref: QueryValue, utmSource: QueryValue) {
  for (const param of [ref, utmSource]) {
    const value = (Array.isArray(param) ? param[0] : param)?.toLowerCase()
    if (value && leadSources.has(value)) return value
  }
}
