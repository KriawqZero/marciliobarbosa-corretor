import type { Metadata } from 'next'
import Link from 'next/link'
import { Breadcrumbs } from '@/components/layout/breadcrumbs'
import { Container } from '@/components/layout/container'
import { BROKER_SIGNATURE } from '@/lib/constants'
import { getLeadSource } from '@/lib/lead-source'
import { buildMetadata } from '@/lib/metadata'
import { ListaDeVisita } from './lista-de-visita'
import { Varanda } from './varanda'
import './impressao.css'

const title = 'Guia de visita a imóveis em Corumbá e Ladário'
const description = 'Checklist para visitar casas e terrenos em Corumbá e Ladário, MS. Confira o sol da tarde, o acesso e as medidas. Marque no celular ou imprima para levar.'

export const metadata: Metadata = buildMetadata({
  path: '/guia-de-visita',
  title,
  description,
  openGraph: { title, description },
  twitter: { title, description },
})

const etapas = [
  {
    nome: 'Da rua ao portão',
    itens: [
      'Percorra o caminho até o trabalho ou a escola no horário em que costuma sair.',
      'Se usa ônibus, caminhe até o ponto e veja onde há sombra para esperar.',
      'Confira a passagem na calçada e o espaço para entrar e sair com o carro.',
    ],
  },
  {
    nome: 'Sol da tarde e calor',
    itens: [
      'Anote a hora da visita e veja quais janelas recebem sol direto.',
      'Repare onde há sombra no quintal quando você usaria esse espaço.',
      'Com o corretor, abra as janelas e sinta como o ar circula pelos cômodos.',
    ],
  },
  {
    nome: 'Na visita à casa',
    itens: [
      'Compare o tamanho da garagem com o carro, incluindo espaço para abrir as portas.',
      'Confira se a geladeira passa pela entrada e cabe no lugar previsto na cozinha.',
      'Imagine a cama no quarto. Dá para circular e abrir o guarda-roupa?',
    ],
  },
  {
    nome: 'Na visita ao terreno',
    itens: [
      'Peça ao corretor que mostre onde começam e terminam as divisas do lote.',
      'Confira a largura da frente e a profundidade. Onde ficariam a entrada e o quintal?',
      'Observe o desnível em relação à rua e pergunte como fica o acesso quando chove.',
    ],
  },
]

const link = 'inline-flex min-h-11 items-center font-semibold text-azul-medio underline underline-offset-4 hover:text-azul-escuro'

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> }

export default async function GuiaDeVisita({ searchParams }: Props) {
  const params = await searchParams
  const source = getLeadSource(params.ref, params.utm_source) ?? 'site'
  const ref = '?ref=' + source

  return (
    <Container className="max-w-5xl py-6 sm:py-10 print:p-0">
      <article id="guia-de-visita">
        <div className="print:hidden">
          <Breadcrumbs items={[{ label: 'Guia de visita' }]} />
        </div>
        <div className="grid items-center gap-3 sm:grid-cols-[3fr_2fr] sm:gap-7 print:block">
          <div>
            <h1 className="text-3xl leading-tight font-bold text-balance text-azul-escuro md:text-4xl lg:text-5xl print:text-2xl">
              {title}
            </h1>
            <p className="mt-4 max-w-prose leading-relaxed text-slate-700 print:mt-2">
              Trabalha no Centro de Corumbá e pensa em morar em Ladário? Experimente o caminho
              de volta para casa no fim do expediente. Ao chegar, veja onde bate o sol da tarde.
            </p>
          </div>
          <Varanda />
        </div>

        <ListaDeVisita>
          <div className="grid gap-x-12 gap-y-6 md:grid-cols-2 print:grid-cols-2 print:gap-x-6 print:gap-y-4">
            {etapas.map(({ nome, itens }) => (
              <section key={nome} className="break-inside-avoid">
                <h3 className="mb-2 text-xl font-semibold text-azul-escuro print:text-lg">{nome}</h3>
                <ul className="divide-y divide-cinza-200">
                  {itens.map(item => (
                    <li key={item}>
                      <label className="flex min-h-11 cursor-pointer items-start gap-3 py-3 leading-6 text-slate-800 hover:bg-cinza-50 print:min-h-0 print:gap-2 print:py-1 print:leading-normal">
                        <input type="checkbox" className="mt-0.5 size-5 shrink-0 cursor-pointer accent-azul-medio print:size-4" />
                        {item}
                      </label>
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          </div>
        </ListaDeVisita>

        <section className="mt-6 break-inside-avoid border-l-4 border-dourado bg-cinza-50 p-5 sm:p-6 print:mt-4 print:p-2">
          <h2 className="text-2xl font-semibold text-azul-escuro print:text-lg">O que perguntar ao corretor?</h2>
          <ul className="mt-3 list-disc space-y-2 pl-5 text-slate-800 marker:text-azul-medio print:mt-1 print:space-y-1">
            <li>Quais móveis, aparelhos ou construções fazem parte da venda?</li>
            <li>O que mudou desde que as fotos do anúncio foram feitas?</li>
            <li>Posso voltar em outro horário para comparar o calor e o barulho da rua?</li>
          </ul>
        </section>

        <section className="mt-8 print:hidden">
          <h2 className="text-2xl font-semibold text-azul-escuro">Quer conhecer um imóvel?</h2>
          <p className="mt-2 max-w-prose leading-relaxed text-slate-700">
            Escolha uma opção e peça a visita na própria seleção. Se já tem o código do imóvel,
            informe a referência e o melhor horário para conversar com a equipe.
          </p>
          <nav aria-label="Escolher um imóvel ou falar com a equipe" className="mt-4 flex flex-wrap items-center gap-x-6 gap-y-2">
            <Link href={'/selecao/casas' + ref} prefetch={false} className={link}>Ver casas</Link>
            <Link href={'/selecao/terrenos' + ref} prefetch={false} className={link}>Ver terrenos</Link>
            <Link href={'/atendimento' + ref} prefetch={false}
              className="inline-flex min-h-12 items-center justify-center rounded-lg bg-azul-escuro px-5 font-semibold text-white hover:bg-azul-medio">
              Falar com a equipe
            </Link>
          </nav>
        </section>

        <div className="mt-4 hidden break-inside-avoid print:block">
          <p>Referência do imóvel ______________________  Data e hora ______________________</p>
          <p className="mt-3">Anotações</p>
          <div className="h-7 border-b border-slate-400" />
          <div className="h-7 border-b border-slate-400" />
          <p className="mt-3">marciliobarbosacorretor.com.br/atendimento</p>
        </div>
        <p className="mt-6 text-sm text-slate-700 print:mt-1">{BROKER_SIGNATURE}</p>
      </article>
    </Container>
  )
}
