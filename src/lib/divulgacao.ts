import { PROPERTY_TYPE_LABEL } from './constants'

export const channels = {
  facebook: 'Página do Facebook', grupo: 'Grupo local', instagram: 'Instagram', whatsapp: 'Status do WhatsApp',
  google: 'Google', placa: 'Placa com QR', indicacao: 'Indicação', creci: 'Portal CRECI',
  buskaza: 'Buskaza', zap: 'Canal Pro · ZAP, Viva Real e OLX',
} as const
export type Channel = keyof typeof channels
export const portals = ['creci', 'buskaza', 'zap'] as const
export type Portal = typeof portals[number]
export type Kit = {
  id: string
  code: string
  version: string
  title: string
  city: string
  neighborhood: string
  type: 'casa' | 'apartamento' | 'terreno' | 'rural' | 'comercial'
  purpose: 'venda' | 'aluguel'
  price: number
  totalArea: number
  builtArea: number | null
  bedrooms: number | null
  bathrooms: number | null
  parkingSpaces: number | null
  photos: string[]
  captions: Record<Channel, string>
  links: Record<Channel, string>
  financing: 'sim' | 'nao' | 'desconhecido'
  cep: string
  usefulArea: number | null
  siteVisible: boolean
}
export type Condition = 'revisar' | 'bloqueado' | 'aprovado' | 'expirado' | 'pausado' | 'indisponivel'
export type Change = 'incluir' | 'atualizar' | 'retirar' | 'manter'
export type Listing = Kit & {
  approvedForRelease: boolean
  releaseSummary: string | null
  photoOptions: string[]
  status: string
  state: Condition
  blockers: string[]
  warnings: string[]
  details: string
  selected: Channel[]
  expiresAt: string | null
  approvedAt: string | null
  reminder: boolean
  revision: number
  portalIssues: Record<Portal,string[]>
  tasks: { channel: Channel, action: Change, externalUrl: string | null, published: boolean }[]
  history: { label: string, createdAt: string }[]
}
export type Preview = {
  role: string
  items: Listing[]
  removals: {id:string,code:string,channel:Channel,externalUrl:string|null,published:boolean,revision:number}[]
  feeds: Record<Portal, {codes:string[],added:string[],removed:string[],changed:string[],blocked:string[],stamp:string}>
}

export function propertyLabel({ title, type }: Pick<Kit, 'title' | 'type'>) {
  if (type === 'casa' && /^sobrado\b/i.test(title.trim())) return 'Sobrado'
  return PROPERTY_TYPE_LABEL[type]
}
