# Central de divulgação

Acesse [Gestão → Divulgação](https://marciliobarbosacorretor.com.br/gestao/divulgacao) com o acesso individual da [fila de atendimento](ATENDIMENTO.md). A senha técnica do aplicativo não dá acesso à central.

## Revisão e aprovação

1. Em **Carteira**, procure o imóvel por código, bairro ou título. O painel inclui os novos cadastros e consulta a carteira ao voltar à aba, a cada minuto com a aba visível e após cada gravação.
2. Em **Revisão**, confira preço, condições, disponibilidade, localização e autorização escrita para divulgar o imóvel e as fotos. Em **Alterar seleção de fotos**, escolha de uma a seis fotos, com a capa primeiro. Exclua da seleção cartazes antigos, documentos e dados pessoais. Essa escolha preserva a galeria do site.
3. Em **Materiais**, revise textos e links. Os botões de cópia exigem ficha visível e aprovação vigente no canal. O ZIP privado inclui artes, QR, fotos e textos de vários destinos. Proteja os arquivos baixados, inclusive após a retirada de uma oferta.
4. Só o corretor autoriza os canais por 1 a 30 dias, dentro do prazo do documento original. Guarde esse documento. Preencha CEP e área útil somente se confirmados. **Liberar para divulgação real** exige ficha visível e confirmação adicional. Confira a marcação a cada renovação. Uma aprovação só para simulação não libera a oferta. Para substituir uma autorização real vigente por simulação, pause e reabra a ficha.
5. Em **Pendências**, confira inclusões, atualizações, baixas e vencimentos. As simulações atualizam apenas registros privados. Uma referência guardada auxilia a conferência e não comprova publicação.

## Canais

- **Página do Facebook**. A seleção pública [Todos](https://marciliobarbosacorretor.com.br/selecao/todos) e as categorias `casas`, `terrenos`, `comerciais` e `rurais` mostram vendas liberadas para a Página. Casas inclui apartamentos. Cada ficha recebe `?ref=facebook`. A central não cria, agenda, altera nem apaga posts. Depois de conferir o post e os imóveis no canal, o corretor registra o link em **Materiais**. A confirmação vincula a versão da ficha ao post. Confira também a prévia que o Facebook guardou.
- **Portal CRECI**. A aba **Portais** compara cada carga à última simulação e gera somente prévias privadas. Não importe essas prévias. A [integração real](FORMATOS-PORTAIS.md) exige que o titular cadastre a URL protegida de padrão CRECI no portal. Confirme as importações existentes antes de ativá-la. Só entram fichas liberadas, elegíveis e com CEP. Confira no painel do portal o resultado da leitura diária, inclusive rejeições e retiradas.
- **Demais canais**. A central gera materiais e simulações. As contas externas, o envio de mensagens e a captação continuam independentes.

## Alterações e retirada

A carteira usa o ID do imóvel. Os códigos iniciais foram associados às fichas da pesquisa. Os demais derivam do ID. A tela mostra os últimos 30 eventos. O preço vem do cadastro. Os alertas sobre outros valores podem incluir entradas e receitas. Confira os textos manualmente.

Edições comerciais, mudanças na seleção de fotos e pausas cancelam a aprovação. Destaque na home e recriação de linhas idênticas da galeria preservam a versão. Há lembrete nos sete últimos dias. Ao vencer, pausar, reservar, vender, alugar ou excluir, o imóvel sai da seleção e deixa de ser elegível para o XML. O catálogo geral segue sua própria regra de visibilidade. Para retomar uma ficha pausada, use **Voltar à revisão** e aprove novamente.

**Confira cada canal externo.** Atualize ou retire os posts necessários e confira o destino dos links compartilhados. O corretor registra a baixa em **Pendências** depois da conferência. Uma simulação não apaga esse registro de publicação. No CRECI, um arquivo válido pode retirar imóveis ausentes. Se sair o último imóvel, o servidor recusa a carga vazia com HTTP 503. Providencie a retirada diretamente com o portal. Interromper a integração não garante a baixa.

## Implantar, testar e reverter

1. Confirme projeto, banco e backup antes de `pnpm exec prisma migrate deploy`. Aplique as migrações aditivas `20261219165500_divulgacao`, `20261219170000_selecao_fotos` e `20261219222100_canais` antes de iniciar o novo código. A aprovação real começa desativada em registros antigos e novos. Configure `CRECI_FEED_TOKEN` somente no servidor conforme o [guia técnico](INFRA.md).
2. O script `scripts/conciliar-divulgacao.ts` usa o inventário privado inicial e só cria vínculos ausentes com `--apply`. Não repita a conciliação sem nova revisão. A consolidação de fotos é uma operação separada, com mapa de reversão e originais preservados.
3. Teste XML sem rede com `node --import tsx scripts/test-portais.ts` e `node --conditions=react-server --import tsx scripts/test-entrega-creci.ts`. No banco descartável, após migrações, dados de teste e build, execute separadamente `node scripts/test-divulgacao.mjs`, `node scripts/memory/smoke.mjs` e `node scripts/test-atendimento.mjs`. Em produção use leituras. Confira HTTP 401 nas APIs privadas sem sessão, 404 na integração com segredo inválido, fichas públicas, sitemap e seleção. Não crie aprovações fictícias.
4. Para desligar a central, configure `PROMOTION_DISABLED=1` e reimplante. A seleção fica vazia, a gestão de divulgação e o XML ficam indisponíveis e os rascunhos continuam protegidos. Para desligar só a entrega do XML, remova `CRECI_FEED_TOKEN` e reimplante. Confira as retiradas externas e as autorizações antes de reativar.
5. Reverta por novo commit, mantendo as migrações, os filtros de rascunhos, áreas e imagens e a invalidação de aprovações. Versões anteriores a `67e1c50` podem expor rascunhos. Versões anteriores à migração de canais ignoram as ocultações. Confira as edições do intervalo antes de religar. Mantenha backups locais fora do Git e do deploy. Restaure a cópia PostgreSQL em banco isolado para comparação e recupere apenas os registros necessários sem sobrescrever edições recentes. No ensaio anterior com Postgres 18 padrão foi preciso omitir os metadados específicos `pg_attver` na saída do pg_restore, preservando o dump original.
