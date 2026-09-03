import 'server-only'
import { revalidatePath } from 'next/cache'

/**
 * Invalida as rotas públicas que exibem imóveis.
 *
 * Antes disso a home era `force-dynamic` para garantir que um cadastro novo
 * aparecesse — o que fazia toda visita ir ao banco. Pior: a página de detalhe
 * (`/imovel/[slug]`) não tinha invalidação nenhuma, então uma edição podia
 * simplesmente não aparecer. Chamar isto depois de cada mutação resolve os dois
 * casos e libera as páginas para serem cacheadas.
 */
export function revalidatePropertyRoutes(slug?: string): void {
  revalidatePath('/')
  revalidatePath('/imoveis')
  revalidatePath('/imoveis/[categoria]', 'page')
  revalidatePath('/sitemap.xml')

  if (slug) {
    revalidatePath(`/imovel/${slug}`)
  } else {
    revalidatePath('/imovel/[slug]', 'page')
  }
}
