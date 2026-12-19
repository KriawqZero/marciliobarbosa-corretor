import { authorize, xmlPreview } from '@/server/divulgacao/operacoes'
import { failure, limit } from '@/server/leads/http'

export async function GET(req: Request) {
  try {
    const actor = await authorize()
    limit(req, 'xml', 40, actor.id)
    const { portal, xml } = await xmlPreview(actor.role, new URL(req.url).searchParams)
    return new Response(xml, { headers: {
      'Content-Type': 'application/xml; charset=utf-8', 'Cache-Control': 'private, no-store',
      'Content-Disposition': 'attachment; filename="previa-' + portal + '.xml"',
      'X-Content-Type-Options': 'nosniff', 'X-Robots-Tag': 'noindex', 'Content-Security-Policy': "default-src 'none'; sandbox",
    } })
  } catch (error) { return failure(error) }
}
