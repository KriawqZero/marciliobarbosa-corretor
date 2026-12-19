import 'server-only'
import { revalidatePath, revalidateTag } from 'next/cache'
import { PROPERTIES_CACHE_TAG } from './constants'
import { pingIndexNow } from './indexnow'

// O primeiro acesso depois de uma edição já deve ler preço e disponibilidade atuais.
export async function revalidatePropertyRoutes(slugs: string[] = []) {
  revalidateTag(PROPERTIES_CACHE_TAG, { expire: 0 })
  const paths = ['/', '/imoveis']
  for (const slug of new Set(slugs)) {
    if (slug) paths.push(`/imovel/${slug}`)
  }
  for (const path of paths) revalidatePath(path)
  revalidatePath('/imoveis/[categoria]', 'page')
  if (!slugs.length) revalidatePath('/imovel/[slug]', 'page')
  revalidatePath('/sitemap.xml')
  revalidatePath('/feed.xml')
  return pingIndexNow(paths)
}
