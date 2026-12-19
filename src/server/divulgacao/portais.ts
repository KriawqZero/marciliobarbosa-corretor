import { BROKER_CRECI, BROKER_EMAIL, BROKER_NAME, BROKER_PHONE_DISPLAY, CITIES, SITE_NAME } from '@/lib/constants'
import type { Kit, Portal } from '@/lib/divulgacao'
import { isRealNeighborhood } from '@/lib/format'

// Somente prévias privadas. Regras, limitações e fontes em docs/FORMATOS-PORTAIS.md.
const categories = {
  apartamento: { creci: 'M-1', vr: 'Residential / Apartment' },
  casa: { creci: 'M-2', vr: 'Residential / Home' },
  terreno: { creci: 'M-4', vr: 'Residential / Land Lot' },
  rural: null,
  comercial: null,
} satisfies Record<Kit['type'], { creci: string, vr: string } | null>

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
  const caption = kit.captions[portal].trim()
  const photos = photosFor(portal, kit.photos)
  if ([code, city, neighborhood, caption, kit.title, kit.links[portal]].some(invalidXml)) {
    issues.push('Remova os caracteres inválidos para XML.')
  }
  if (!code.trim() || code !== code.trim()) issues.push('Confira o código de referência.')
  if (!/^\d{5}-?\d{3}$/.test(cep) || cep.replace('-', '') === '00000000') {
    issues.push('Informe o CEP real do imóvel com 8 dígitos.')
  }
  if (!CITIES.some(name => name === city) || !isRealNeighborhood(neighborhood)) issues.push('Confira a cidade e o bairro.')
  if (!categories[type]) issues.push(`O tipo ${type} exige um subtipo confirmado para o portal.`)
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
  const category = categories[kit.type]!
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
    <obs>${cdata(kit.captions.creci)}</obs>
    <reference_code>${xml(kit.code)}</reference_code>
    <master_type>${category.creci}</master_type>
    <type>${category.creci}-T-1</type>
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
  const category = categories[kit.type]!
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
    <PropertyType>${category.vr}</PropertyType>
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

export function portalXml(portal: Portal, kits: Kit[]): string {
  // Nunca descartar imóveis silenciosamente. Uma ausência no arquivo pode significar retirada.
  if (!kits.length || new Set(kits.map(kit => kit.code)).size !== kits.length || kits.some(kit => portalIssues(portal, kit).length)) {
    throw new Error('A prévia exige uma seleção válida, sem pendências ou referências repetidas.')
  }
  const declaration = '<?xml version="1.0" encoding="UTF-8"?>\n<!-- PRÉVIA PRIVADA. NÃO IMPORTAR. -->'
  if (portal === 'creci') {
    return `${declaration}
<!-- Conferir a inscrição de pessoa física antes de qualquer uso externo. -->
<publish xmlns="http://tempuri.org/XMLSchema1.xsd">
  <client_info><creci>${BROKER_CRECI.replace(/\D/g, '')}-F</creci></client_info>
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
