# Atendimento pelo site

## Abrir o piloto

1. Em [Gestão](https://marciliobarbosacorretor.com.br/gestao), use **Primeiro acesso com código**. O código individual vale por sete dias, é consumido uma vez e define o perfil. Use e-mail próprio e senha nova de pelo menos 12 caracteres. A sessão dura até 12 horas. Saia ao concluir, especialmente em aparelho compartilhado.
2. **Corretor** vê contatos, notas e prazos. **Operação** vê totais e origens dos pedidos reais. A senha do app e a senha da gestão são independentes. O login técnico de cadastro não habilita o painel.
3. Com o perfil do corretor, mantenha a captação pausada. Use **Testar formulário**, preencha com dados fictícios, envie e confira o protocolo em **Ver testes**. Atualize a fila se necessário. Testes privados ficam fora das estatísticas, da aba do aplicativo e dos avisos externos.
4. Combine quem confere os pedidos. Com a fila acompanhada, selecione **Abrir formulários** e confirme. Para voltar aos contatos diretos, selecione **Pausar captação**. Novos envios públicos são recusados mesmo em uma aba antiga. O histórico continua acessível.
5. Abra a ficha de um imóvel disponível ou uma busca vazia e confira o formulário. O WhatsApp e o telefone continuam disponíveis. O sistema não lê conversas desses canais.

## Operação diária

- O painel atualiza a cada 30 segundos enquanto a aba está visível. Com a aba fechada não há alerta visual. Se o aviso por e-mail estiver desligado, mantenha uma rotina de conferência.
- Abra o pedido, escolha **Assumir** e salve. Depois de realmente responder, use **Já respondi** e salve. Telefone e e-mail abrem os aplicativos do aparelho. Textos sugeridos são editáveis ou copiáveis. Nada é enviado ao interessado pelo sistema.
- Os primeiros prazos consideram 15 minutos de expediente no período preferido. A referência é o horário de Campo Grande, de segunda a sexta das 7h às 17h e sábado das 7h às 12h, sem exceção automática para feriados. O prazo é uma meta interna. Registre o próximo retorno em horário de MS e conclua o lembrete depois.
- Visita solicitada ainda precisa de confirmação pelo corretor e proprietário. A fila impede a primeira confirmação de visita sem imóvel vinculado disponível. Em solicitações gerais, combine o imóvel e o horário por atendimento humano. Não há sincronização de calendário.
- Registre o resultado em **Negócio fechado** ou **Encerrado sem negócio**. Encerramento sem negócio pede motivo. Evite dados financeiros e documentos nas notas. O status do negócio não muda o anúncio. A atualização do estoque continua pelo cadastro.
- Um link de campanha pode terminar em `?ref=grupo` ou `?utm_source=facebook`. A [lista permitida](../src/lib/lead-source.ts) evita guardar textos livres. O canal acompanha o clique de um card no catálogo em que a referência está presente. Outras navegações podem perder a referência. Não há cookie de atribuição. Cliques em WhatsApp ou telefone não contam como pedidos.
- Atender os direitos de acesso, correção e eliminação pelo canal da [política de privacidade](https://marciliobarbosacorretor.com.br/privacidade). A revisão dos prazos de conservação e o descarte dos dados são manuais nesta versão.

## Administração técnica

Use a máquina administrativa e confira o destino de `DATABASE_URL`. Os comandos abaixo escrevem no banco selecionado. O utilitário não imprime credenciais. Os convites ficam em arquivos individuais, com permissão 0600 em `backups/acessos`. Nunca publique esses arquivos. Um novo convite para o mesmo perfil ainda não ativado invalida o anterior.

```bash
node --env-file=.env scripts/acesso-atendimento.mjs convite corretor
node --env-file=.env scripts/acesso-atendimento.mjs convite operacao
```

Para revogar o acesso de um perfil, use `bloquear` no lugar de `convite`. Para permitir novo login com a mesma senha, use `desbloquear`. As duas operações encerram as sessões daquele perfil. Bloquear o corretor também pausa a entrada. O desbloqueio não reabre a captação. O script não substitui a senha de usuário existente. A recuperação de senha ainda requer intervenção administrativa.

**Avisos opcionais.** Por padrão ficam desligados. Configure no servidor `LEAD_EMAIL_ENABLED=1`, `RESEND_API_KEY`, `LEAD_ALERT_FROM` com domínio verificado e `LEAD_ALERT_TO` com a caixa aprovada do corretor. Confira antes o destino da URL do site. Ao gravar um novo pedido real nessa configuração, também é gravada uma tarefa de aviso genérico sem dados do cliente, processada após a resposta. Novas tentativas ocorrem em envios e leituras da fila pelo corretor, até cinco tentativas em 23 horas, sem agendador independente. O serviço usa [idempotência no Resend](https://resend.com/docs/api-reference/emails/send-email). Para desligar, retire a habilitação no servidor. A fila continua sendo a referência de pedidos pendentes.

**Reversão em produção.**

1. Pausar no painel. Como alternativa de emergência, configurar `LEAD_INTAKE_DISABLED=1` no serviço e implantar. A pausa protege a entrada real, os testes privados continuam restritos ao corretor. Para habilitar novamente, remover a variável e conferir o controle do painel.
2. Se for necessário voltar a aplicação inteira, escolher a implantação conciliada `e3b45ee` na Railway, ou publicar um commit de reversão das mudanças posteriores. Não reescrever o histórico. Manter as tabelas e colunas aditivas para conservar pedidos e notas. Não restaurar o dump antigo sobre dados novos.
3. Conferir home, catálogo, privacidade, WhatsApp, ficha, sitemap e autenticação do app. Na versão anterior a aba de leads não diferencia testes privados, e os novos recursos da gestão ficam indisponíveis. Antes de retomar a versão nova, verificar a migração e o estado da pausa.

## Testes locais

Somente com um PostgreSQL descartável `memory_bench`, usuário homônimo em `127.0.0.1:55439`, definido em `DATABASE_URL`. Configurar URL local e desabilitar credenciais de terceiros no ambiente de teste. Os scripts recusam outros destinos. A base de atendimento precisa começar sem perfis.

```bash
pnpm exec prisma migrate deploy
node scripts/memory/fixtures.mjs
pnpm lint
pnpm exec tsc --noEmit
pnpm build
node scripts/memory/smoke.mjs
node scripts/test-atendimento.mjs
```
