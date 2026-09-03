# Infraestrutura e runtime

Estado presente. Última revisão: 03/09/2026.

## Onde roda

Railway, projeto `marciliobarbosacorretor.com.br`, ambiente `production`.

| Serviço | Papel |
|---|---|
| `marciliobarbosa-corretor` | o app Next.js |
| `Postgres` | banco |
| `Bucket` / `Console` | mídia (S3-compatível), servida por `media.marciliobarbosacorretor.com.br` |

Build por **Railpack** (sem Dockerfile, sem `railway.json`): ele detecta o projeto
Node, roda `pnpm install --frozen-lockfile` + `pnpm build` e sobe com `pnpm start`.
O Node do build é o 22.x — `engines.node: ">=22"` no `package.json` documenta o piso.

O container enxerga **24 GB de RAM e 24 vCPU**. Esse é o limite do plano, não uma
reserva; o serviço atende menos de 20 acessos por dia.

## Consumo de memória: o que aprendemos

O serviço estabilizava em ~1,7 GB de RSS com CPU média de 0,005 vCPU. A causa não
é vazamento nem carga — é o **otimizador de imagem do Next**.

Medido localmente, com o acervo real (602 imagens):

| Cenário | RSS ocioso | Após 120 encodes |
|---|---|---|
| sem ajuste | 137 MB | **425 MB** |
| com os ajustes abaixo | 132 MB | **262 MB** |

O RSS não volta depois dos encodes. Cada variante (`deviceSizes` × formato ×
qualidade) é um encode em libvips, o AVIF é o mais caro deles, e o glibc não
devolve as arenas ao SO. Com o container expondo 24 GB, o V8 fixa o teto de heap
em ~4 GB e nunca sofre pressão para coletar — então o processo simplesmente
acumula enquanto o deploy fica de pé.

**Ajustes aplicados:**

- `NODE_OPTIONS=--max-old-space-size=320` — no script `start` do `package.json`,
  **não** como variável do Railway. Variável de serviço vale também para o
  `next build`, e um teto baixo ali quebra o build quando o projeto crescer.
- `VIPS_CONCURRENCY=2`, `UV_THREADPOOL_SIZE=4`, `MALLOC_ARENA_MAX=2` — variáveis
  do serviço no Railway. Limitam as threads do libvips (que por padrão seguem o
  número de vCPUs visíveis, ou seja 24) e a fragmentação do alocador.

**Ainda na mesa, não aplicado:** `next.config.ts` pede AVIF *e* WebP em 7 larguras
com 3 níveis de qualidade. Sair do AVIF cortaria o encode mais caro pela metade,
ao custo de ~30-40% mais bytes por foto. É trade-off de produto, não de infra.

## Acesso ao banco

**Uma instância de Prisma por processo**, em `src/lib/prisma.ts`, com pool de 5
conexões. Antes o service de imóveis e as quatro rotas de API faziam cada um o
seu `new PrismaClient` — cinco clients, cinco pools contra o mesmo Postgres.

- `prisma` (pode ser `null`) — para código que precisa tolerar ausência de
  `DATABASE_URL`, como o service usado durante o build.
- `requirePrisma()` — para route handlers. **Chame dentro do handler**, nunca no
  topo do módulo: o Next avalia o módulo no build, e um throw ali quebra o build.

## Cache e revalidação

A home é **ISR de 5 minutos** (`export const revalidate = 300`). As páginas de
listagem e detalhe são dinâmicas porque dependem de `searchParams`/`params`.

Toda mutação em `/api/imovel` (POST, PUT, DELETE) chama
`revalidatePropertyRoutes()` de `src/lib/revalidate.ts`, que derruba home,
`/imoveis`, categorias, sitemap e a página do imóvel afetado.

**Isso não é opcional.** A home era `force-dynamic` justamente para garantir que
um cadastro novo aparecesse; o ISR só é seguro porque a invalidação existe. Se
surgir um caminho de escrita novo (outra rota, um job), ele precisa chamar a
mesma função — senão o corretor cadastra e não vê.

Efeito colateral a saber: a home passou a ser gerada **no build**, então o build
agora depende do Postgres estar acessível.

## Camada de serviço

`src/data/services/properties.ts` usa `import 'server-only'`, não `'use server'`.
A diretiva antiga transformava as 11 funções exportadas em Server Actions
públicas — endpoints POST invocáveis do navegador, incluindo um
`getProperties(filter)` sem limite de resultados. Era a origem dos erros
`Failed to find Server Action` no log.

## Versões

Next 16.3.4 · React 19.2.8 · Prisma 7.10 (gerador `prisma-client` +
`@prisma/adapter-pg`, sem engine Rust) · sharp 0.35.4 · Tailwind 4.3.3.

Deliberadamente **não** atualizados, por serem major sem ganho para o site:
TypeScript 7, ESLint 10, OpenAI SDK 7, Prisma 8 (ainda RC).
