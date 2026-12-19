import type { Metadata } from 'next'
import { Suspense } from 'react'
import { ContactRequest } from '@/components/leads/lead-request'
import { Container } from '@/components/layout/container'
import { Breadcrumbs } from '@/components/layout/breadcrumbs'
import { ContactSection } from '@/components/shared/contact-section'
import { JsonLd } from '@/components/shared/json-ld'
import { buildContactPageJsonLd, buildGraph } from '@/lib/jsonld'
import { BROKER_NAME, BROKER_PHONE_DISPLAY } from '@/lib/constants'
import { buildMetadata } from '@/lib/metadata'

/// Era a única página sem canônica, sem imagem social e fora do `buildMetadata`
/// — ou seja, sem as diretivas de robots do resto do site. Compartilhada no
/// WhatsApp, aparecia sem foto nenhuma.
export const metadata: Metadata = buildMetadata({
  path: '/contato',
  title: {
    absolute: `Contato — ${BROKER_NAME}, Corretor em Corumbá-MS`,
  },
  description: `Fale com ${BROKER_NAME}, corretor de imóveis em Corumbá-MS e Ladário-MS. Atendimento por WhatsApp ${BROKER_PHONE_DISPLAY}, telefone e e-mail.`,
  alternates: {
    canonical: '/contato',
  },
})

export default function ContatoPage() {
  return (
    <section className="py-8 lg:py-12">
      <Container>
        <Breadcrumbs items={[{ label: 'Contato' }]} />

        <div className="mx-auto max-w-4xl">
          <div className="mb-8 text-center">
            <h1 className="text-2xl font-bold text-cinza-900 sm:text-3xl">
              Entre em Contato
            </h1>
            <p className="mt-2 text-cinza-600">
              Estou à disposição para ajudar você a encontrar o imóvel ideal.
              Escolha o canal de sua preferência.
            </p>
          </div>

          <ContactSection />

          <Suspense fallback={null}>
            <ContactRequest />
          </Suspense>
        </div>
      </Container>

      <JsonLd data={buildGraph(buildContactPageJsonLd())} />
    </section>
  )
}
