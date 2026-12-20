# Infraestrutura e runtime

Estado presente. Última revisão em 20/12/2026.

## Onde roda

Railway, projeto `testeabc-123`, ambiente `production`. Confirmar sempre o domínio `marciliobarbosacorretor.com.br` e o repositório antes de uma operação.

| Serviço | Papel |
|---|---|
| `teste-abc123` | o app Next.js conectado ao branch `master` do GitHub |
| `Postgres` | banco |
| `Bucket` / `Console` | mídia (S3-compatível), servida por `media.marciliobarbosacorretor.com.br` |

Build por **Railpack** (sem Dockerfile, sem `railway.json`): ele detecta o projeto
Node, roda `pnpm install --frozen-lockfile` + `pnpm build` e sobe com `pnpm start`.
O projeto requer Node 22 ou superior. O gerenciador é pnpm 10.32.1.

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

O deploy de 15/10 já gerava WebP como único formato de saída, com fallback
para o formato de origem. Preservamos essa escolha e o redimensionamento.
Ver [medições históricas e scripts recuperados](MEMORY-REVIEW.md).

## Acesso ao banco

**Uma instância de Prisma por processo**, em `src/lib/prisma.ts`, com pool de 5
conexões. Antes o service de imóveis e as quatro rotas de API faziam cada um o
seu `new PrismaClient` — cinco clients, cinco pools contra o mesmo Postgres.

- `prisma` (pode ser `null`) — para código que precisa tolerar ausência de
  `DATABASE_URL`, como o service usado durante o build.
- `requirePrisma()` — para route handlers. **Chame dentro do handler**, nunca no
  topo do módulo: o Next avalia o módulo no build, e um throw ali quebra o build.

## Cache e revalidação

A home é **ISR de 5 minutos** (`export const revalidate = 300`). As listagens são dinâmicas.
A ficha usa ISR sob demanda com teto de 600 segundos.

O PUT e o DELETE de imóveis com `siteVisible=true` chamam
`revalidatePropertyRoutes()` de `src/lib/revalidate.ts` para invalidar home,
listagens, categorias, sitemap, RSS e ficha afetada e avisar o IndexNow.
O POST salva um rascunho privado e não avisa buscadores. Leituras públicas
filtram por visibilidade e usam a versão `visible-v3` das chaves de cache.
Mudanças diretas no banco não passam pelo PUT. Invalide as rotas e a
tag do catálogo ao mudar fichas, visibilidade, áreas ou fotos por fora da API.

As rotas `/selecao/[categoria]` e `/api/integracoes/creci/[token]` são
dinâmicas. A seleção compartilha a leitura entre metadados e cartões
somente na mesma requisição. Aprovar ou pausar na central vale na próxima
consulta e dispensa revalidação do catálogo. A prévia salva pelo Facebook
e a importação do CRECI têm ciclos independentes.

Sem banco durante o build a home espera a requisição para renderizar.
A conexão de produção precisa estar disponível em runtime.

## Camada de serviço

`src/data/services/properties.ts` usa `import 'server-only'`, não `'use server'`.
A diretiva antiga transformava as 11 funções exportadas em Server Actions
públicas — endpoints POST invocáveis do navegador, incluindo um
`getProperties(filter)` sem limite de resultados. Era a origem dos erros
`Failed to find Server Action` no log.

## Versões

Next 16.4.6 · React 19.2.9 · Prisma 7.10 (gerador `prisma-client` +
`@prisma/adapter-pg`, sem engine Rust) · sharp 0.35.6 · Tailwind 4.3.3.

Deliberadamente **não** atualizados, por serem major sem ganho para o site:
TypeScript 7, ESLint 10, OpenAI SDK 7, Prisma 8 (ainda RC).

## Conciliação de 19/12/2026

O código publicado em 15/10 continha uma revisão de memória sobre a base
`2fef228` que ainda não estava no histórico do GitHub. A conciliação incorpora
aquela revisão e os cinco commits locais até `493240f`. As medições históricas
não representam garantias de consumo. Os overrides no pnpm aplicam correções
pontuais em três dependências do CLI Prisma. Removê-los quando as dependências
diretas incorporarem as correções e repetir validação, migrações e testes.

A cópia prévia inclui bundle Git, dois arquivos de fontes e dump PostgreSQL no
diretório local `backups/20261219-pre-captacao`, fora de Git e do deploy.
O arquivo principal guarda os fontes do site, o auxiliar inclui medições e
scripts. Não publicar backups. Versões antigas não filtram rascunhos. Consulte o procedimento da central antes de qualquer reversão.
O rollback de código não exige restauração do banco nem alterações no bucket.

## Captação e atendimento

A migração aditiva `20261219160500_atendimento` deve preceder a versão com
a fila. O comando de aplicação é `pnpm exec prisma migrate deploy`. O projeto
versiona o cliente Prisma em `src/generated/prisma`. Depois de alterar o
schema, regenerá-lo antes de compilar e conferir o diff da migração.

As páginas `/contato`, `/imovel/[slug]`, `/imoveis` e `/imoveis/[categoria]`
consultam `GET /api/leads/status` separadamente no navegador. O estado é
privado e sem cache. O POST também consulta o estado no servidor. A gestão
e as solicitações do cliente não invalidam o catálogo nem alteram mídia.
A migração aditiva `20261219235500_triagem` precede a versão que inclui
`/atendimento` e o link em `/selecao/[categoria]`. O POST de `/api/leads`
aceita `qualification` opcional e pode devolver `matches` com o protocolo.
O modelo Lead ganhou `qualification`, `privateIntake` e `handoffAt`. A fila em
`/api/gestao/fila` respeita o perfil. O PATCH em `/api/leads/[id]` aceita
`action=repassar` com versão e nota opcional. O GET com Bearer e as estatísticas
do aplicativo excluem pedidos privados antes do repasse. Preserve esses filtros
em qualquer reversão. O site não depende de um processo local para receber pedidos.

O [guia de atendimento](ATENDIMENTO.md) cobre ativação, variáveis opcionais,
verificações, revogação e retorno à versão conciliada.

Em 20/12, as seleções passaram a aceitar `cidade`, `bairro` e `ate` em reais
inteiros, com `ref` ou `utm_source` da lista de canais. Os filtros atuam
apenas sobre o conjunto aprovado. A rota permanece dinâmica e fora do índice.
Cada botão de visita usa `/atendimento?ref=grupo&imovel=MB23&pedido=visita`
com a referência e a origem do cartão. A foto e o preço vêm da seleção atual.
O POST de `/api/leads` aceita intenção `visita` com `qualification.reference`
como alternativa ao ID da ficha. A transação confere versão, disponibilidade,
validade e canal antes de gravar. Uma visita desatualizada recebe HTTP 409.
O pedido permanece privado até o repasse. Não há migração, configuração nova,
revalidação adicional ou alteração nos arquivos do MinIO. Reverter o commit
de filtros e visita restaura o formulário anterior sem apagar pedidos.

## Central de divulgação e canais

Veja [rotina, migrações, testes e reversão](DIVULGACAO.md). O banco ganhou
`Property.siteVisible`, `Promotion`, `PromotionEvent` e `PromotionTarget`.
Os DTOs `Kit`, `Listing` e `Preview` vivem em `src/lib/divulgacao.ts`.
A gestão usa `/gestao/divulgacao` e `/api/gestao/divulgacao`, com subrotas
`/foto` e `/xml` privadas e sem cache. O XML da gestão é uma prévia.

Antes de iniciar o código de canais, aplique `20261219222100_canais`.
`Property.hideArea` omite as metragens estruturadas e `PropertyImage.hidden`
retira a imagem da galeria pública. Substitua também a capa se necessário.
O GET público de imóveis devolve áreas ocultas como `null`. Com Bearer,
o aplicativo continua lendo os dados originais e rascunhos. A rota usa
`Vary: Authorization` e `private, no-store`.

`Promotion.approvedForRelease` separa aprovação real de simulação.
`releaseSummary` guarda o resumo da versão aprovada. O campo
`PromotionTarget.publishedVersion` identifica a versão conferida da
publicação, independente de `simulatedVersion`. A seleção pública serve
somente vendas elegíveis para Facebook, com `noindex` e referência nas
fichas. A central não opera a conta da Página.

Configure `CRECI_FEED_TOKEN` somente no servidor para habilitar a
[entrega do CRECI](FORMATOS-PORTAIS.md). Use pelo menos 36 bytes aleatórios
em base64url sem preenchimento. Trate a URL completa como segredo. Evite
registrá-la em logs, monitoramento ou Git. O serviço filtra as aprovações
reais elegíveis, verifica as fotos e relê a carteira antes de responder
com XML sem cache. Segredo ausente ou inválido retorna 404. Falha de
validação, alteração durante a leitura ou carga vazia retorna 503.

A central verifica arquivos definitivos pelo domínio conhecido de mídia
e gera JPEGs privados com Sharp. Ela não grava, apaga, move ou altera
permissões no MinIO. O fluxo anterior de upload continua usando endereços
diretos de mídia. Uma pessoa que já conhece a URL original pode abri-la,
mesmo com a ficha fora do catálogo. Não enviar documentos ou fotos sigilosas.
QR e ZIP são gerados sob demanda com qrcode e fflate no navegador.

O script pontual `scripts/consolidar-fotos.ts` copia as fotos temporárias
com `--apply`, verifica os objetos e salva um mapa local. Não altera o banco
nem apaga as origens. A troca de URLs deve preservar o mapa para reversão.

`PROMOTION_DISABLED=1` desativa a central e a entrega do XML e esvazia a
seleção, mantendo a proteção de rascunhos. Para parar só o XML, retire
`CRECI_FEED_TOKEN`. Reimplante após alterar as variáveis. Desligamento e
rollback não retiram posts nem garantem a remoção do último imóvel no
portal. Confira os dois canais. Preserve os filtros de rascunhos, áreas
e imagens ao reverter. Veja o [procedimento de reversão](DIVULGACAO.md).

O mapa em `src/lib/legacy-property-slugs.ts` mantém a URL que citava o
preço antigo do MB18. O site responde 307 preservando a origem da visita,
a API de leitura reconhece o endereço anterior e o sitemap usa o atual.
Ao reverter a troca do slug no banco, reverta o mapa na mesma entrega.
