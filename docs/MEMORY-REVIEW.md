# Revisão de memória — 15/10/2026

## Escopo e isolamento

Base: `2fef228d257650fa41a775c1bcd261ffe6bc2bda`, merge do PR #5, obtido de
`origin/master`. Branch de revisão: `perf/memory-review-2026-10-15`.

A cópia de `/mnt/Files/Projetos/marciliobarbosa-corretor` tinha cinco commits
locais além do remoto; a de `/mnt/Home-shared/Projetos01/marciliobarbosa-corretor`
tinha alterações não commitadas. Ambas foram preservadas. Esta revisão usa um
clone separado, sem `.env`, sem dados reais e sem credenciais de produção.

Nenhuma alteração no Railway, merge, push, deploy ou reinício de produção.
O banco de teste é um container descartável, sem volume persistente, publicado
somente em `127.0.0.1:55439`. O servidor Next de teste escuta em `127.0.0.1:4319`.
Não foram feitas requisições de carga ao site nem ao armazenamento público.

## Alterações propostas

- Next e eslint-config-next: **16.2.0 → 16.4.1**, com atualização do lockfile e
  das dependências transitivas necessárias à resolução desses pacotes. React
  **19.2.4**, Sharp **0.34.5**, Prisma/adapter **7.5.0** e pg **8.20.0** foram
  mantidos nas versões resolvidas do baseline.
- Imagens: saída WebP, preservando resize, qualidades 70/75/85, larguras até
  2560 e cache mínimo de 30 dias. Clientes sem WebP continuam recebendo o
  fallback do otimizador. Há um custo em bytes, medido abaixo.
- Prisma: um cliente e um pool por processo, compartilhado pelo serviço de
  imóveis e pelas rotas `imovel`, `user`, `leads` e `stats`. O registro em
  `globalThis` também cobre módulos compilados separadamente e recargas em dev.
  Os padrões de tamanho e timeout do pg foram preservados. A ausência de
  `DATABASE_URL` continua sendo tolerada durante avaliação dos módulos no build.
- Busca: sincronização condicional do campo com a URL durante o render,
  corrigindo a regra `react-hooks/set-state-in-effect` do novo lint. O rascunho
  digitado é mantido enquanto a URL não muda.

Não houve alteração na home dinâmica, nos TTLs das consultas/detalhes, na
invalidação do catálogo, nos contratos HTTP/DTOs ou no ciclo de objetos S3.
O vídeo do hero foi preservado. Não foi adicionado limite de heap/RAM nem
ajuste de threads/alocador.

## Compatibilidade do Next

A versão instalada declara Node `>=20.9.0` e aceita React `^19.0.0`; React
19.2.4 satisfaz esse peer. Os builds foram executados com Node **24.21.0**.
Prisma 7.5 também foi gerado com esse Node. Não foi necessário aplicar codemod
para as APIs usadas nesta atualização dentro do Next 16. O aviso preexistente
da convenção `middleware` continua; a migração para `proxy` não é necessária
para esta revisão de memória.

O motivo adicional para atualizar é a correção de segurança na versão 16.4.1.
Isso não comprova redução de memória de produção. O ganho de até 90% divulgado
no 16.3 se refere a desenvolvimento e não foi usado como estimativa neste teste.

Fontes oficiais consultadas em 15/10/2026:

- [Release 16.4.1 e avisos de segurança](https://github.com/vercel/next.js/releases/tag/v16.4.1)
- [Next 16.4](https://nextjs.org/blog/next-16-4)
- [Next 16.3](https://nextjs.org/blog/next-16-3)
- [Guia de atualização](https://nextjs.org/docs/app/guides/upgrading/version-16)
- [Formatos, qualidade e cache de imagens](https://nextjs.org/docs/app/api-reference/components/image)

## Método

Host Fedora/Linux, Intel i5-12400, 12 CPUs lógicas disponíveis, cerca de 31 GiB
de RAM. Mesmo Node, host, banco, dados, arquivos JPEG e sequência de requisições
em todas as variantes. Ambiente do servidor construído explicitamente, sem
herdar `NODE_OPTIONS`, `MALLOC_ARENA_MAX`, `VIPS_CONCURRENCY`, chaves de IndexNow
ou credenciais AWS. Nenhum limite artificial de memória e nenhum GC forçado.
O computador não é uma máquina dedicada de benchmark.

Fixtures determinísticas: 24 imóveis com uma imagem cada, apontando para 8
JPEGs sintéticos de 3200×2400. Os checksums e tamanhos estão em
`benchmarks/memory/fixtures.json`. As imagens são texturas/gradientes, não
fotografias representativas do acervo. PostgreSQL 17 temporário, com o schema
das migrations do projeto. Nenhum MinIO é necessário: as imagens vêm de
`public/memory-fixtures`, passam pela API real `/_next/image` e mantêm o custo
de decodificação/resize/encode, sem medir rede nem download de originais remotos.

Cada execução cria um processo novo após limpar o cache de imagens, o cache de
dados e as páginas de detalhes geradas para as fixtures. Sequência:

1. Readiness via `/robots.txt` e 15 segundos de repouso inicial.
2. 33 leituras: três ciclos de home, listagem, categoria, busca, dois detalhes,
   sitemap, feed e APIs de imóveis/stats/leads. APIs administrativas usam token
   sintético local. Concorrência 4.
3. 48 pedidos de imagens: 8 originais × larguras 640/1080/1920 × dois headers
   Accept (`image/avif,image/webp` e `image/webp`), qualidade 75, concorrência 4.
   As mesmas URLs e headers são usados em todas as variantes. São 48 variantes
   possíveis no baseline e 24 com WebP-only; pedidos simultâneos da mesma
   variante podem compartilhar o processamento.
4. Repetição das mesmas 48 imagens, agora com cache quente.
5. Mais 33 leituras de páginas/APIs com cache quente.
6. 30 segundos de repouso após a carga, sem forçar coleta.

São **162 requisições medidas por execução**. As variantes foram repetidas
duas vezes e executadas sequencialmente. A ordem dos casos isolados foi WebP,
Next, Prisma, baseline, baseline, Prisma, Next, WebP; a combinação final foi
medida depois. Duas execuções exploratórias anteriores do baseline, com preload
CommonJS, não entram na comparação final, que usa o mesmo preload ESM em todos
os casos.

`scripts/memory/sample.mjs` coleta `process.memoryUsage()` a cada 100 ms no
próprio processo Next: RSS, heapUsed, heapTotal, external e arrayBuffers.
O pico usa também `process.resourceUsage().maxRSS` (KiB no Linux). Nenhuma rota
de diagnóstico foi adicionada ao site. A coleta termina junto com o processo.
Latências incluem leitura do corpo completo. Contagem de conexões é observada
após cada etapa, excluindo a conexão do medidor; não é o pico instantâneo.

As fases muito rápidas podem não ter amostra de memória dentro da janela de
100 ms: nesse caso, o JSON contém `null`, não zero. A memória de repouso é a
mediana das amostras dos 30 segundos, não uma garantia de estabilização por
horas. RSS é do processo Next, não do container completo nem do Postgres.

## Resultados e validação

Faixas das duas execuções de cada caso; MiB = 1.048.576 bytes. O repouso final
é a mediana de cada janela de 30 s. Os resultados completos estão em
`benchmarks/memory/comparison.json` e nos `*/summary.json` individuais.

| Variante | RSS inicial (MiB) | Pico RSS (MiB) | RSS após carga (MiB) | Conexões após páginas |
|---|---:|---:|---:|---:|
| Baseline Next 16.2.0, AVIF + WebP | 169,4–169,7 | 784,1–843,5 | 530,4–584,8 | 25 |
| Só Next/eslint-config 16.4.1 | 129,3–130,3 | 852,1–864,3 | 587,7–601,0 | 25 |
| Só WebP, Next 16.2.0 | 171,7–174,0 | 395,2–409,1 | 336,9–359,3 | 25 |
| Só Prisma compartilhado, Next 16.2.0 | 166,5–167,2 | 813,0–839,6 | 529,3–571,7 | 10 |
| Final: Next 16.4.1 + WebP + Prisma + ajuste do filtro | 130,8 | 468,1–468,4 | 393,0–397,2 | 10 |

Todas as conexões de aplicação observadas já tinham fechado ao fim do repouso
de 30 s, tanto no baseline quanto nas variantes. Não houve alteração no timeout.

| Variante | Heap usado após carga (MiB) | External após carga (MiB) | ArrayBuffers após carga (MiB) |
|---|---:|---:|---:|
| Baseline | 55,17–55,22 | 11,06 | 0,78 |
| Só Next 16.4.1 | 56,41–56,81 | 11,00–11,02 | 0,71–0,74 |
| Só WebP | 55,40–55,61 | 11,00–11,06 | 0,71–0,78 |
| Só Prisma compartilhado | 53,39–53,43 | 10,87 | 0,71 |
| Final | 54,83–55,18 | 11,02–11,06 | 0,86–0,90 |

ArrayBuffers já está incluído em external; não somar essas colunas. Também não
somar heap/external a RSS, que já inclui memória residente dessas regiões.

| Variante | p95 imagens frias (ms) | p95 imagens quentes (ms) | p95 páginas frias (ms) | p95 páginas quentes (ms) | Bytes das 48 imagens |
|---|---:|---:|---:|---:|---:|
| Baseline | 1376,7–1640,7 | 2,9–3,0 | 321,9–326,5 | 54,7–83,0 | 4.995.187 |
| Só Next 16.4.1 | 1207,1–1439,2 | 4,4–7,2 | 360,4–371,3 | 43,5–70,6 | 4.071.048 |
| Só WebP | 344,0–351,3 | 6,1–6,5 | 351,8–799,9 | 53,0–70,6 | 5.849.536 |
| Só Prisma compartilhado | 1433,8–1452,8 | 3,8–5,7 | 327,0–339,8 | 57,1–58,5 | 4.995.187 |
| Final | 332,0–338,4 | 6,6–7,2 | 367,3–370,8 | 43,9–51,9 | 5.849.536 |

Cada ciclo quente de imagens teve **48 HITs**. O ciclo frio teve 48 respostas
MISS; com WebP-only há coalescência de pedidos concorrentes para a mesma
variante. Os 1.620 pedidos medidos nas dez execuções terminaram com status 200,
sem erros nem timeouts. O caso WebP teve uma repetição de páginas frias com
p95 de 799,9 ms: não foi excluída. A janela curta, a carga em rajada e a máquina
compartilhada limitam conclusões sobre latência de visitantes reais.

**Interpretação:**

- A combinação final teve pico médio 42,5% menor e RSS mediano de repouso
  pós-carga médio 29,1% menor que o baseline **neste teste local**. Essas médias
  de duas execuções não são uma projeção de GB ou de custo do Railway.
- WebP-only foi a mudança isolada com diferença clara de RSS nesta carga. A
  combinação não é aditiva: o final consumiu mais que WebP-only no Next antigo.
- Next 16.4.1 reduziu o RSS inicial, mas não demonstrou redução do pico ou do
  repouso depois de processar imagens. A atualização foi mantida pela versão
  corrigida e compatibilidade validada, sem promessa de economia de RAM.
- Prisma reduziu as conexões observadas de 25 para 10 sem reduzir o padrão de
  capacidade do pool. A diferença de RSS isolada ficou dentro da variação dos
  casos com AVIF; não há evidência para atribuir grande economia de RAM ao ORM.
- O heap usado final permaneceu perto de 55 MiB, mesmo com RSS muito maior.
  O padrão é compatível com custo de imagens em memória nativa e/ou retenção
  pelo alocador, mas não identifica sozinho qual subsistema retém os bytes.
  Não foi feito perfil nativo ou estudo de vazamento de longa duração.

**Custo das imagens:**

- As 24 respostas para clientes WebP totalizaram 2.924.768 bytes em todas as
  variantes. No baseline, os 24 pedidos com suporte a AVIF somaram 2.070.419
  bytes. WebP-only acrescentou **17,1%** no conjunto misto e **41,3%** no grupo
  que recebia AVIF do deploy atual.
- A atualização do Next também alterou a saída AVIF: os mesmos pedidos somaram
  1.146.280 bytes no 16.4.1. O código instalado mudou o mapeamento de qualidade
  AVIF de `q - 20` para `round(q * 50 / 80)`; com q=75, isso é **55 → 47** no
  encoder. Portanto, mesmos URLs/q não significam qualidade visual equivalente
  entre versões. Não foi feita avaliação visual/SSIM dos formatos.
- Contra o caso Next 16.4.1 ainda com AVIF, o final WebP transfere **43,7%** mais
  bytes no conjunto misto, e **155,2%** mais no grupo que receberia AVIF. Esse
  custo deve entrar na revisão antes de publicar WebP-only. As imagens seguem
  otimizadas; os 8 originais somam 24.659.803 bytes e não são enviados diretamente
  como substituição dos thumbnails.

**Verificações concluídas:**

- Instalação pelo lockfile, geração Prisma 7.5 e migrations somente no banco
  descartável. Os três casos isolados e o final compilaram em produção.
- Build final com ambiente limpo **sem DATABASE_URL**, incluindo checagem
  TypeScript. Evidência: `benchmarks/memory/validation/build.log`.
- ESLint completo sem erros ou avisos após o ajuste do filtro; `git diff --check`.
- Dez grupos de verificações de HTTP/CRUD em `scripts/memory/smoke.mjs`, todos
  aprovados. Evidência: `benchmarks/memory/smoke/summary.json`. Incluem SSR,
  busca, categoria inválida com 404, auth de stats/leads, criação/duplicidade e
  validação de usuário, omissão de passwordHash, cadastro/edição/exclusão de
  imóvel e sua propagação à home, resize nas qualidades 70/75/85, lightbox de
  2560, fallback JPEG e rejeição de largura/qualidade não permitidas.
- No navegador, em `/imoveis` local: rascunho digitado sem trocar resultados,
  envio da busca, voltar restaurando o campo/resultado anterior e limpar tudo
  esvaziando o campo/restaurando os 24 anúncios. Sem erros no console da página.

O teste de invalidação tolera a revalidação assíncrona preexistente: consulta
novamente por até 3 s. Não afirma consistência estrita na primeira leitura.
O vídeo do hero, home e helper de revalidação têm diff vazio contra a base.

## Limites e pendências para revisão

Não há bloqueio para revisar a branch. O teste é sintético e curto, com 8
imagens grandes e 24 anúncios, PostgreSQL local e concorrência 4. Não modela o
acervo real, navegação com cache do navegador, rede/CDN, downloads do bucket,
upload multipart/S3, OpenAI, RSS do container completo ou dias de funcionamento.
Upload e escrita de mídia continuam com o fluxo existente e não foram testados
contra armazenamento remoto. Não foi necessário instalar ferramentas novas.

A versão Node, comando efetivo de start/override, variáveis de threads/alocador,
cache, tráfego e perfil do processo em produção não foram inspecionados neste
trabalho. Por isso os ~2 GB vistos no Railway continuam sem diagnóstico direto.
Não foi estimada economia financeira. Publicação e qualquer medição em produção
ficam para uma decisão posterior; esta entrega termina nos commits locais.

## Reprodução segura

Use uma cópia isolada e Node 24. Não carregue `.env` de produção. É necessário
ter pnpm e Docker já disponíveis. Este exemplo inicia apenas um serviço local
descartável e deve ser usado em uma porta livre:

```sh
pnpm install --frozen-lockfile
docker run --detach --rm --name mb-memory-bench-20261015 \
  --publish 127.0.0.1:55439:5432 --tmpfs /var/lib/postgresql/data:rw \
  --env POSTGRES_USER=memory_bench \
  --env POSTGRES_PASSWORD=synthetic-local-only \
  --env POSTGRES_DB=memory_bench postgres:17
export DATABASE_URL=postgresql://memory_bench:synthetic-local-only@127.0.0.1:55439/memory_bench
node node_modules/prisma/build/index.js generate
node node_modules/prisma/build/index.js migrate deploy
node scripts/memory/fixtures.mjs
NEXT_TELEMETRY_DISABLED=1 NEXT_PUBLIC_SITE_URL=http://127.0.0.1:4319 \
  node node_modules/next/dist/bin/next build
node scripts/memory/run.mjs my-run
node scripts/memory/smoke.mjs
docker stop mb-memory-bench-20261015
```

O gerador e os runners recusam banco que não seja `memory_bench`, usuário
`memory_bench`, host `127.0.0.1`, porta `55439`. O runner verifica se a porta do
Next está livre, usa apenas paths locais fixos e encerra somente seu processo.
Para repetir as variantes históricas, use as revisões indicadas nos JSONs em
worktrees separados, instale o lockfile correspondente, gere o cliente e
reutilize as mesmas fixtures. Cada configuração de imagens exige novo build.
`scripts/memory/report.mjs` agrega os dez JSONs nomeados nesta comparação.

Os JPEGs gerados, logs de servidor e amostras brutas são ignorados pelo Git;
os resumos, checksums, scripts e este relatório ficam versionados. As amostras
brutas continuam disponíveis nos diretórios de execução locais.
