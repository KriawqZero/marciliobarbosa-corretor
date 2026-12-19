import { BROKER_CRECI, BROKER_EMAIL, BROKER_NAME, BROKER_PHONE_DISPLAY, BROKER_SIGNATURE, CITIES, SITE_NAME } from '@/lib/constants'
import type { Kit, Portal } from '@/lib/divulgacao'
import { isRealNeighborhood } from '@/lib/format'

// Regras, limitações e tabelas oficiais em docs/FORMATOS-PORTAIS.md.
const vrCategories = {
  apartamento: 'Residential / Apartment',
  casa: 'Residential / Home',
  terreno: 'Residential / Land Lot',
  rural: null,
  comercial: null,
} satisfies Record<Kit['type'], string | null>

const ruralTypes = new Map([
  ['fazenda', 'M-5-T-1'], ['chacara', 'M-5-T-2'], ['haras', 'M-5-T-3'],
  ['rancho', 'M-5-T-4'], ['sitio', 'M-5-T-5'], ['terreno rural', 'M-5-T-6'],
])
const commercialTypes = new Map([
  ['barracao comercial', 'M-3-T-1'], ['galpao comercial', 'M-3-T-6'],
  ['predio comercial', 'M-3-T-11'], ['sala comercial', 'M-3-T-15'],
  ['salao comercial', 'M-3-T-16'],
])

// Só classificar o bem anunciado. Uma referência a um prédio nas proximidades
// ou à venda de um negócio não identifica o tipo do imóvel à venda.
function creciSubtype({ type, title }: Kit) {
  const name = title.normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLowerCase()
    .replace(/^(?:vende-se|aluga-se|venda de|locacao de)\s+/, '').replace(/\s+/g, ' ')
  if (type === 'apartamento') return 'M-1-T-1'
  if (type === 'terreno') return 'M-4-T-1'
  if (type === 'casa') {
    if (/^sobrado\b/.test(name) && !/\b(ou|casa|apartamento|comercial)\b/.test(name)) return 'M-2-T-2'
    return /\bsobrado\b/.test(name) ? null : 'M-2-T-1'
  }
  if ((type !== 'rural' && type !== 'comercial') || /\bou\b/.test(name)) return null
  const choices = type === 'rural' ? ruralTypes : commercialTypes
  const matches = [...ruralTypes.keys(), ...commercialTypes.keys()].filter(term => new RegExp('\\b' + term + '\\b').test(name))
  return matches.length === 1 && name.startsWith(matches[0]) ? choices.get(matches[0]) : null
}

function creciCaption(kit: Kit) {
  const text = kit.captions.creci.trim()
  if (!text || text.endsWith(BROKER_SIGNATURE)) return text
  return text + '\n' + BROKER_SIGNATURE
}

function xml(value: string): string {
  return value.trim().replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;').replaceAll("'", '&apos;')
}

function cdata(value: string): string {
  return '<![CDATA[' + value.trim().replaceAll(']]>', ']]]]><![CDATA[>') + ']]>'
}

function invalidXml(value: string): boolean {
  return /[^\t\n\r\u0020-\uD7FF\uE000-\uFFFD\u{10000}-\u{10FFFF}]/u.test(value)
}

function photosFor(portal: Portal, photos: string[]): string[] {
  const extension = portal === 'creci' ? /\.(jpe?g|png|webp)$/i : /\.jpe?g$/i
  return [...new Set(photos)].filter(photo => {
    try {
      const url = new URL(photo)
      return url.protocol === 'https:' && !url.username && !url.password && !url.search && !url.hash
        && extension.test(url.pathname) && !/\s/.test(photo) && !invalidXml(photo)
    } catch {
      return false
    }
  })
}

export function portalIssues(portal: Portal, kit: Kit): string[] {
  const issues: string[] = []
  const { code, cep, city, neighborhood, price, type, bedrooms, bathrooms, parkingSpaces } = kit
  const caption = portal === 'creci' ? creciCaption(kit) : kit.captions[portal].trim()
  const photos = photosFor(portal, kit.photos)
  if ([code, city, neighborhood, caption, kit.title, kit.links[portal]].some(invalidXml)) {
    issues.push('Remova os caracteres inválidos para XML.')
  }
  if (!code.trim() || code !== code.trim()) issues.push('Confira o código de referência.')
  if (!/^\d{5}-?\d{3}$/.test(cep) || cep.replace('-', '') === '00000000') {
    issues.push('Informe o CEP real do imóvel com 8 dígitos.')
  }
  if (!CITIES.some(name => name === city) || !isRealNeighborhood(neighborhood)) issues.push('Confira a cidade e o bairro.')
  if (!(portal === 'creci' ? creciSubtype(kit) : vrCategories[type])) {
    issues.push(`O tipo ${type} exige um subtipo confirmado para o portal.`)
  }
  if (!Number.isFinite(price) || price <= 0) issues.push('Informe um preço válido.')
  if ([bedrooms, bathrooms, parkingSpaces].some(value => value != null && (!Number.isSafeInteger(value) || value < 0))) {
    issues.push('Confira as quantidades de quartos, banheiros e vagas.')
  }
  if (portal === 'creci') {
    if (Number.isFinite(price) && Number(price.toFixed(2)) !== price) issues.push('O preço do CRECI deve ter no máximo duas casas decimais.')
    if (!caption || caption.length > 500) issues.push('Confira a descrição do CRECI, de até 500 caracteres.')
    if (!photos.length) issues.push('O CRECI exige ao menos uma foto com link direto para o arquivo.')
    return issues
  }

  if (code.length > 50) issues.push('O código no VRSync deve ter até 50 caracteres.')
  if (kit.title.trim().length < 10 || kit.title.trim().length > 100) issues.push('O título deve ter de 10 a 100 caracteres.')
  if (caption.length < 50 || caption.length > 3000) issues.push('A descrição deve ter de 50 a 3.000 caracteres.')
  if (/<\/?[a-z][^>]*>/i.test(kit.title + '\n' + caption)) issues.push('Remova o HTML do título ou da descrição.')
  if (!Number.isSafeInteger(price)) issues.push('O VRSync exige preço em reais inteiros.')
  if (photos.length < 5) issues.push('O VRSync exige ao menos 5 fotos JPG distintas, de até 7 MB cada.')
  if (type === 'casa' || type === 'apartamento') {
    if (!Number.isSafeInteger(kit.usefulArea) || kit.usefulArea == null || kit.usefulArea <= 0) {
      issues.push('Confirme a área útil em m² inteiros para o VRSync.')
    }
    if (bedrooms == null || bathrooms == null) issues.push('Informe quantos quartos e banheiros o imóvel tem.')
  } else if (type === 'terreno' && (!Number.isSafeInteger(kit.totalArea) || kit.totalArea <= 0)) {
    issues.push('Informe a área total do terreno em m² inteiros.')
  }
  return issues
}

function count(tag: string, value: number | null): string {
  return value == null ? '' : `<${tag}>${value}</${tag}>`
}

function creciProperty(kit: Kit): string {
  const subtype = creciSubtype(kit)
  if (!subtype) throw new Error('Subtipo do CRECI não confirmado.')
  const category = subtype.split('-T-')[0]
  const sale = kit.purpose === 'venda'
  const price = kit.price.toFixed(2)
  const composition = count('vagancy', kit.parkingSpaces) + count('bathroom', kit.bathrooms) + count('bedroom', kit.bedrooms)
  const photos = photosFor('creci', kit.photos).map((photo, i) =>
    `<photo><order>${i + 1}</order><big_file_url>${cdata(photo)}</big_file_url><small_file_url>${cdata(photo)}</small_file_url><label>Foto ${i + 1}</label></photo>`)
  return `<property>
  <common_data>
    ${kit.totalArea > 0 && Number.isFinite(kit.totalArea) ? `<total_area>${kit.totalArea.toFixed(2)}</total_area>` : ''}
    ${kit.usefulArea && kit.usefulArea > 0 && Number.isFinite(kit.usefulArea) ? `<useful_area>${kit.usefulArea.toFixed(2)}</useful_area>` : ''}
    ${kit.financing === 'desconhecido' ? '' : `<financing>${kit.financing === 'sim' ? 1 : 0}</financing>`}
    <obs>${cdata(creciCaption(kit))}</obs>
    <reference_code>${xml(kit.code)}</reference_code>
    <master_type>${category}</master_type>
    <type>${subtype}</type>
    <purpose>
      <season_available>0</season_available>
      ${sale ? '' : `<rent_price>${price}</rent_price>`}<rent_available>${sale ? 0 : 1}</rent_available>
      ${sale ? `<sell_price>${price}</sell_price>` : ''}<sell_available>${sale ? 1 : 0}</sell_available>
    </purpose>
    <address>
      <show_map>0</show_map><show_address>0</show_address>
      <neighborhood>${cdata(kit.neighborhood)}</neighborhood>
      <city>${cdata(kit.city)}</city><state>MS</state>
      <zipcode>${kit.cep.replace('-', '')}</zipcode>
    </address>
  </common_data>
  ${composition ? `<composition>${composition}</composition>` : ''}
  <photos>${photos.join('\n')}</photos>
</property>`
}

function vrListing(portal: 'buskaza' | 'zap', kit: Kit): string {
  const category = vrCategories[kit.type]!
  const sale = kit.purpose === 'venda'
  const photos = photosFor(portal, kit.photos).map((photo, i) =>
    `<Item medium="image"${i === 0 ? ' primary="true"' : ''}>${xml(photo)}</Item>`)
  return `<Listing>
  <ListingID>${xml(kit.code)}</ListingID>
  <Title>${cdata(kit.title)}</Title>
  <TransactionType>${sale ? 'For Sale' : 'For Rent'}</TransactionType>
  <PublicationType>STANDARD</PublicationType>
  ${kit.siteVisible ? `<DetailViewUrl>${xml(kit.links[portal])}</DetailViewUrl>` : '<!-- Link futuro. Página indisponível no site. -->'}
  <Media>${photos.join('\n')}</Media>
  <Details>
    <UsageType>Residential</UsageType>
    <PropertyType>${category}</PropertyType>
    <Description>${cdata(kit.captions[portal])}</Description>
    ${sale ? `<ListPrice currency="BRL">${kit.price}</ListPrice>` : `<RentalPrice currency="BRL" period="Monthly">${kit.price}</RentalPrice>`}
    ${Number.isSafeInteger(kit.totalArea) && kit.totalArea > 0 ? `<LotArea unit="square metres">${kit.totalArea}</LotArea>` : ''}
    ${kit.type === 'terreno' ? '' : `<LivingArea unit="square metres">${kit.usefulArea}</LivingArea>`}
    ${count('Bedrooms', kit.bedrooms)}${count('Bathrooms', kit.bathrooms)}
    ${kit.parkingSpaces == null ? '' : `<Garage type="Parking Space">${kit.parkingSpaces}</Garage>`}
  </Details>
  <Location displayAddress="Neighborhood">
    <Country abbreviation="BR">Brasil</Country>
    <State abbreviation="MS">Mato Grosso do Sul</State>
    <City>${xml(kit.city)}</City><Neighborhood>${xml(kit.neighborhood)}</Neighborhood>
    <PostalCode>${kit.cep.replace('-', '')}</PostalCode>
  </Location>
  <ContactInfo><Name>${xml(BROKER_NAME)}</Name><Email>${xml(BROKER_EMAIL)}</Email></ContactInfo>
</Listing>`
}

// A entrega confere autorização e vigência. A inscrição do titular precisa
// ser confirmada pelo responsável antes de configurar o acesso do portal.
export function portalXml(portal: Portal, kits: Kit[], options?: { live: boolean }): string {
  const live = options?.live === true
  if (live && portal !== 'creci') throw new Error('Somente o CRECI aceita uma carga real.')
  if (live && kits.some(kit => !kit.siteVisible)) throw new Error('A carga contém uma ficha privada.')
  if (live && kits.some(kit => photosFor('creci', kit.photos).length !== kit.photos.length)) {
    throw new Error('Há fotos inválidas ou repetidas na carga do CRECI.')
  }
  // Nunca descartar imóveis silenciosamente. Uma ausência no arquivo pode significar retirada.
  if (!kits.length || new Set(kits.map(kit => kit.code)).size !== kits.length || kits.some(kit => portalIssues(portal, kit).length)) {
    throw new Error('O XML exige uma seleção válida, sem pendências ou referências repetidas.')
  }
  const declaration = '<?xml version="1.0" encoding="UTF-8"?>' + (live ? '' : '\n<!-- PRÉVIA PRIVADA. NÃO IMPORTAR. -->')
  if (portal === 'creci') {
    const registration = BROKER_CRECI.replace(/\D/g, '')
    if (!registration || /-J\b/i.test(BROKER_CRECI)) throw new Error('Confira a inscrição da pessoa física.')
    return `${declaration}${live ? '' : '\n<!-- Conferir a inscrição de pessoa física antes de qualquer uso externo. -->'}
<publish xmlns="http://tempuri.org/XMLSchema1.xsd">
  <client_info><creci>${registration}-F</creci></client_info>
  <properties>${kits.map(creciProperty).join('\n')}</properties>
</publish>`
  }
  return `${declaration}
${portal === 'buskaza' ? '<!-- VRSync proposto para Buskaza. Homologação pendente. -->' : ''}
<ListingDataFeed xmlns="http://www.vivareal.com/schemas/1.0/VRSync"
  xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"
  xsi:schemaLocation="http://www.vivareal.com/schemas/1.0/VRSync http://xml.vivareal.com/vrsync.xsd">
  <Header>
    <Provider>${xml(SITE_NAME)}</Provider>
    <Email>${xml(BROKER_EMAIL)}</Email>
    <ContactName>${xml(BROKER_NAME)}</ContactName>
    <Telephone>${xml(BROKER_PHONE_DISPLAY)}</Telephone>
  </Header>
  <Listings>${kits.map(kit => vrListing(portal, kit)).join('\n')}</Listings>
</ListingDataFeed>`
}
