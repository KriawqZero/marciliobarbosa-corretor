import { singlePhoto } from '@/server/divulgacao/carteira'
import { previewPhoto } from '@/server/divulgacao/fotos'
import { authorize } from '@/server/divulgacao/operacoes'
import { failure, limit, RequestError } from '@/server/leads/http'

export async function GET(req: Request) {
  try {
    const actor = await authorize()
    limit(req, 'foto', 600, actor.id)
    const params = new URL(req.url).searchParams
    const id = params.get('id') || ''
    const index = params.get('index') || ''
    if (!/^[0-9]{1,4}$/.test(index) || !id) throw new RequestError('Seleção inválida.')
    const src = await singlePhoto(id, params.get('version') || '', Number(index))
    if (!src) throw new RequestError('Foto indisponível. Atualize a ficha.', 404)
    return new Response(new Uint8Array(await previewPhoto(src, id)), { headers: {
      'Content-Type': 'image/jpeg', 'Cache-Control': 'private, no-store', 'X-Robots-Tag': 'noindex',
      'Cross-Origin-Resource-Policy': 'same-origin', 'X-Content-Type-Options': 'nosniff',
    } })
  } catch (error) { return failure(error) }
}
