# Integração do CRECI e prévias privadas dos portais

Em 19/12/2026, o módulo [portais.ts](../src/server/divulgacao/portais.ts) monta texto em memória. A chamada padrão `portalXml(portal, kits)` continua gerando uma prévia privada. Como os importadores podem ignorar comentários, mantenha os arquivos de prévia fora de qualquer painel de integração.

A chamada explícita `portalXml('creci', kits, { live: true })` gera XML sem o aviso de prévia. O gerador recusa essa opção para os outros portais, para rascunhos fora do site e para fotos inválidas ou repetidas. Ele não acessa a conta, não transfere dados nem confirma publicação. Antes da ativação, o corretor precisa confirmar a identidade do anunciante, a inscrição e as autorizações de divulgação.

## Como conferir a prévia

- Confira a carteira completa por destino, incluindo retiradas. Uma referência repetida, uma seleção vazia ou um imóvel com pendência impede gerar o conjunto. Um arquivo parcial pode fazer um portal retirar anúncios ausentes.
- O gerador confere a extensão de URLs HTTPS diretas e distintas. Para VRSync, só entram fotos com extensão `.jpg` ou `.jpeg`. A conferência do conteúdo e tamanho das imagens fica fora do gerador.
- Confira CEP, bairro, município, preço e finalidade. O CEP vem do cadastro de divulgação do próprio imóvel. A validação local confere formato e zeros, sem consultar os Correios. Um CEP pode identificar a rua. O XML omite logradouro, número, complemento e coordenadas. Revise também textos e fotos.
- A prévia VRSync trata aluguéis como mensais, casas e apartamentos como padrão e terrenos como residenciais. Não use essa classificação para temporada, pontos comerciais, terrenos comerciais ou classes específicas. Os tipos rural e comercial permanecem pendentes no VRSync.
- A área útil precisa ser confirmada separadamente da construída. A prévia preserva o código de referência original. Os contatos comerciais vêm das constantes públicas do site. Confirme com o titular a inscrição e a caixa que deverá receber os pedidos antes de considerar uma integração.

## Portal CRECI

Usamos a [especificação do Portal CRECI](https://ajuda.portalcreci.org.br/documenta%C3%A7%C3%A3o-integra%C3%A7%C3%A3o-xml) e as tabelas de [campos](https://docs.google.com/spreadsheets/d/1_CDzgqeJbdRkGUtGScHe9ZL6F5x1Cn5IgTnH8ea0_bI/htmlembed), [tipos](https://docs.google.com/spreadsheets/d/11wd8n91F9DmyYkjCWnFs_jhUaqCFqayG_DgzT-xAP28/htmlembed) e [subtipos](https://docs.google.com/spreadsheets/d/1WAlQgV5UaV3Ab4ZWBStF6RvsvPDk8O0_e1aA-7O99cw/htmlembed) incorporadas pelo portal. Os [termos de uso](https://ajuda.portalcreci.org.br/termo-de-uso) limitam a descrição a 500 caracteres.

- Para pessoa física, o XML usa os dígitos de `BROKER_CRECI` e o sufixo `-F`. Confira a inscrição e o nome profissional registrado antes de ativar a integração. A assinatura `BROKER_SIGNATURE` integra a descrição e conta no limite de 500 caracteres. A [Resolução COFECI 1.065, arts. 2º e 6º](https://intranet.cofeci.gov.br/arquivos/legislacao/resolucao_1065_07_nova.pdf) rege identificação e destaque do registro.
- O padrão CRECI pede CEP válido com oito dígitos, cidade e UF compatíveis, bairro e pelo menos um imóvel por carga. A tabela não limita `reference_code` a dígitos. Área útil e financiamento são opcionais. O [formato ZAP antigo](https://docs.google.com/spreadsheets/d/1A1Dacw7QS3QYiR77BghF2TXoe7a8HdfmQ3q4qR5RJ94/htmlembed) aceito pelo CRECI é outro leiaute, com área útil obrigatória e CEP opcional. Este módulo usa o padrão próprio do CRECI.
- O subtipo padrão é `M-1-T-1` para apartamento, `M-2-T-1` para casa e `M-4-T-1` para terreno. Casas anunciadas explicitamente como sobrados usam `M-2-T-2`. Sobrados com uso comercial ou outras classificações no título ficam pendentes. A tag de vagas se escreve `vagancy`. O financiamento desconhecido fica ausente.
- Para os tipos rural e comercial, confira o título e o bem em oferta. O gerador reconhece fazenda, chácara, haras, rancho, sítio e terreno rural no início do título. Também reconhece barracão, galpão, prédio, sala ou salão qualificados como comerciais. Ofertas de empresas, mercados ou pontos de negócio sem subtipo inequívoco permanecem pendentes. O título não confirma a inclusão do imóvel no negócio.
- O XML usa `show_address=0` e `show_map=0`. O manual aponta que os controles estavam em implantação. Confira a exibição real com o portal antes de liberar qualquer informação sensível.
- É preciso ao menos uma foto com endereço direto. O gerador reaproveita a mesma foto nas duas dimensões. Confirmar na homologação os formatos aceitos, a necessidade de miniatura separada e a leitura dos códigos alfanuméricos.

### Entrega do XML pelo site

A [rota GET](../src/app/api/integracoes/creci/%5Btoken%5D/route.ts) responde em `https://marciliobarbosacorretor.com.br/api/integracoes/creci/{token}.xml`. A extensão segue o exemplo do manual. O serviço também aceita o token sem extensão. Cadastre somente um endereço e mantenha-o estável.

- O responsável técnico configura `CRECI_FEED_TOKEN` somente no servidor. Gere pelo menos 36 bytes aleatórios e codifique em base64url sem preenchimento, com 48 ou mais caracteres. Guarde esse valor como segredo. Quem tiver o endereço poderá ler a carga. Entregue a URL apenas ao titular por canal privado e oculte o caminho em registros de acesso, relatórios, proxies e monitoramento.
- O [serviço de entrega](../src/server/divulgacao/entrega-creci.ts) lê a carteira e inclui somente imóveis disponíveis e visíveis no site, aprovados para publicação real, dentro da validade, com o CRECI selecionado e sem pendências gerais ou do canal. Uma simulação não libera o envio. Antes de responder, o serviço verifica as fotos e lê novamente a carteira. Confere a seleção, as versões, as revisões, os vencimentos e o XML.
- Token ausente ou inválido e `PROMOTION_DISABLED=1` resultam em HTTP 404. Uma falha de leitura ou de foto, um XML inválido, uma mudança durante a verificação ou um lote vazio resultam em HTTP 503 sem conteúdo. As respostas têm `private, no-store` e `noindex`. A rota apenas lê dados e não altera a carteira nem o armazenamento de fotos.
- Para suspender a entrega do CRECI, remova `CRECI_FEED_TOKEN` do servidor. O bloqueio interrompe novas consultas, mas anúncios importados podem continuar visíveis. Acompanhe a retirada no painel com o titular. Se a URL vazar, revogue o segredo e combine a troca com o portal para manter o controle dos imóveis antigos.

### Ativação pelo corretor

1. Confirme a autorização escrita dos proprietários para os anúncios e as imagens. A [Lei 6.530/1978, art. 20, III a V](https://www.planalto.gov.br/ccivil_03/leis/l6530.htm) também exige o número de registro de loteamento ou incorporação nos casos aplicáveis. Os [termos do Portal CRECI](https://ajuda.portalcreci.org.br/termo-de-uso) vedam duplicidade entre anunciantes para o mesmo imóvel.
2. O titular ativo e adimplente acessa o [portal](https://portalcreci.org.br/) pelo link enviado ao seu e-mail `@creci.org.br`. O uso é pessoal. O [CRECI-MS orienta a criação desse e-mail](https://crecims.gov.br/noticia.php?id=905). O integrador fornece a URL estável do XML e informa o padrão CRECI. O corretor confere as importações existentes antes de cadastrá-la no menu de importações.
3. O portal lê a URL diariamente. Confira no [painel de importação](https://ajuda.portalcreci.org.br/) os erros, avisos e imóveis publicados. Cada leitura da mesma URL atualiza os dados e remove os imóveis e fotos ausentes. Para mudar uma foto, use um novo endereço de arquivo. Não troque nem exclua a URL para interromper a divulgação. Isso pode deixar anúncios antigos fora do controle da integração.
4. Se toda a carga precisar sair, o gerador recusará um arquivo vazio. Providencie a retirada com o portal. Em caso de transação, o item 5.10 dos termos exige retirada imediata e comunicação ao CRECI em até 24 horas. Confira também as solicitações de revalidação após 90 dias sem atualização.

## Canal Pro e Buskaza

O [Grupo OLX recomenda VRSync](https://developers.grupozap.com/feeds/xml-formats/). A presença em ZAP, Viva Real e OLX depende da conta e do plano do [Canal Pro](https://ajuda.zapimoveis.com.br/s/article/o-que-e-o-canal-pro). A prévia não integra uma conta avulsa da OLX.

- O [manual do anúncio](https://developers.grupozap.com/feeds/vrsync/elements/listing.html) pede identificação única, título de 10 a 100 caracteres, CEP e pelo menos cinco fotos JPG de até 7 MB cada. O gerador seleciona uma única capa, usa `displayAddress="Neighborhood"` e omite o link da ficha quando ela está indisponível no site.
- O [manual dos detalhes](https://developers.grupozap.com/feeds/vrsync/elements/details.html) exige descrição de 50 a 3.000 caracteres e valores inteiros para preço e metragem. Para casas e apartamentos, conferimos área útil, quartos e banheiros. Para terreno usamos a área total conforme a regra específica. A mesma página traz um aviso geral sobre obrigatoriedade de `LivingArea`. Confirmar o caso de terreno na homologação, sem inventar uma área útil.
- O [cabeçalho](https://developers.grupozap.com/feeds/vrsync/elements/header.html) usa o próprio site como provedor provisório. O exemplo inclui `PublishDate`. A prévia não tem data de publicação e omite esse campo. Na homologação, conferir o contato técnico e o preenchimento dessa data. A verificação local de XML bem formado não comprova aceitação pelo importador.
- O [Buskaza](https://www.buskaza.com.br/blog/blog/como-integrar-seu-crm-com-o-buskaza-e-otimizar-sua-rotina-imobiliaria/) descreve a integração por XML com sistemas parceiros. A [ImobiBrasil](https://ajuda.imobibrasil.com.br/integracao-portais/portais-para-integracao) identifica VRSync para esse destino. Usamos o mesmo formato e os mesmos limites como proposta conservadora, ainda sem especificação oficial completa para este sistema próprio. Confirmar aceitação, limites, regras de exclusão e encaminhamento de contatos com o Buskaza.

Os arquivos de prévia VRSync devem ficar fora de qualquer integração externa.

## Teste local

Execute `node --import tsx scripts/test-portais.ts`. O ensaio usa dados sintéticos para testar prévias, subtipos, assinatura, recusas e XML de integração em memória. Também simula o cancelamento de aprovações sem banco ou rede. Com Python 3 disponível, o teste usa a biblioteca padrão para interpretar os XMLs e conferir o conteúdo dos campos.

Execute `node --conditions=react-server --import tsx scripts/test-entrega-creci.ts` para exercitar os controles de acesso, a seleção da carteira, os cabeçalhos e a recusa de cargas vazias, incompletas ou alteradas durante a verificação. O teste usa um segredo temporário e simula as leituras e as fotos em memória.
