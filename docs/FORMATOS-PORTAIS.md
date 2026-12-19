# Prévia privada dos portais

Em 19/12/2026, o módulo [portais.ts](../src/server/divulgacao/portais.ts) só monta texto em memória. Ele não contata os portais, não baixa fotos e não publica um endereço para leitura. O comentário de prévia alerta quem abrir o arquivo. Importadores de XML podem ignorar comentários, portanto mantenha o arquivo privado e fora de qualquer painel de integração.

## Como conferir a prévia

- Confira a carteira completa por destino, incluindo retiradas. Uma referência repetida, uma seleção vazia ou um imóvel com pendência impede gerar o conjunto. Um arquivo parcial pode fazer um portal retirar anúncios ausentes.
- O gerador confere a extensão de URLs HTTPS diretas e distintas. Para VRSync, só entram fotos com extensão `.jpg` ou `.jpeg`. A conferência do conteúdo e tamanho das imagens fica fora do gerador.
- Confira CEP, bairro, município, preço e finalidade. O CEP vem do cadastro de divulgação do próprio imóvel. A validação local confere formato e zeros, sem consultar os Correios. Um CEP pode identificar a rua. O XML omite logradouro, número, complemento e coordenadas. Revise também textos e fotos.
- A prévia trata aluguéis como mensais, casas e apartamentos como padrão e terrenos como residenciais. Não use essa classificação para temporada, pontos comerciais, terrenos comerciais ou classes específicas. O cadastro atual não distingue os subtipos de imóvel rural e comercial, que ficam pendentes.
- A área útil precisa ser confirmada separadamente da construída. A prévia preserva o código de referência original. Os contatos comerciais vêm das constantes públicas do site. Confirme com o titular a inscrição e a caixa que deverá receber os pedidos antes de considerar uma integração.

## Portal CRECI

Usamos a [especificação do Portal CRECI](https://ajuda.portalcreci.org.br/documenta%C3%A7%C3%A3o-integra%C3%A7%C3%A3o-xml) e as tabelas de [campos](https://docs.google.com/spreadsheets/d/1_CDzgqeJbdRkGUtGScHe9ZL6F5x1Cn5IgTnH8ea0_bI/htmlembed), [tipos](https://docs.google.com/spreadsheets/d/11wd8n91F9DmyYkjCWnFs_jhUaqCFqayG_DgzT-xAP28/htmlembed) e [subtipos](https://docs.google.com/spreadsheets/d/1WAlQgV5UaV3Ab4ZWBStF6RvsvPDk8O0_e1aA-7O99cw/htmlembed) incorporadas pelo portal. Os [termos de uso](https://ajuda.portalcreci.org.br/termo-de-uso) limitam a descrição a 500 caracteres.

- A inscrição no XML usa os dígitos de `BROKER_CRECI` e o sufixo `-F` como hipótese de pessoa física, ainda sujeita a confirmação. A tabela pede `reference_code` e não explicita restrição a dígitos.
- O subtipo padrão é `M-1-T-1` para apartamento, `M-2-T-1` para casa e `M-4-T-1` para terreno. A tag de vagas se escreve `vagancy` na tabela. O financiamento desconhecido fica ausente.
- A prévia usa `show_address=0` e `show_map=0`. O manual aponta que os controles estavam em implantação. Confira a exibição real com o portal antes de liberar qualquer informação sensível.
- É preciso ao menos uma foto com endereço direto. O gerador reaproveita a mesma foto nas duas dimensões. Confirmar na homologação os formatos aceitos, a necessidade de miniatura separada e a leitura dos códigos alfanuméricos.

## Canal Pro e Buskaza

O [Grupo OLX recomenda VRSync](https://developers.grupozap.com/feeds/xml-formats/). A presença em ZAP, Viva Real e OLX depende da conta e do plano do [Canal Pro](https://ajuda.zapimoveis.com.br/s/article/o-que-e-o-canal-pro). A prévia não integra uma conta avulsa da OLX.

- O [manual do anúncio](https://developers.grupozap.com/feeds/vrsync/elements/listing.html) pede identificação única, título de 10 a 100 caracteres, CEP e pelo menos cinco fotos JPG de até 7 MB cada. O gerador seleciona uma única capa, usa `displayAddress="Neighborhood"` e omite o link da ficha quando ela está indisponível no site.
- O [manual dos detalhes](https://developers.grupozap.com/feeds/vrsync/elements/details.html) exige descrição de 50 a 3.000 caracteres e valores inteiros para preço e metragem. Para casas e apartamentos, conferimos área útil, quartos e banheiros. Para terreno usamos a área total conforme a regra específica. A mesma página traz um aviso geral sobre obrigatoriedade de `LivingArea`. Confirmar o caso de terreno na homologação, sem inventar uma área útil.
- O [cabeçalho](https://developers.grupozap.com/feeds/vrsync/elements/header.html) usa o próprio site como provedor provisório. O exemplo inclui `PublishDate`. A prévia não tem data de publicação e omite esse campo. Na homologação, conferir o contato técnico e o preenchimento dessa data. A verificação local de XML bem formado não comprova aceitação pelo importador.
- O [Buskaza](https://www.buskaza.com.br/blog/blog/como-integrar-seu-crm-com-o-buskaza-e-otimizar-sua-rotina-imobiliaria/) descreve a integração por XML com sistemas parceiros. A [ImobiBrasil](https://ajuda.imobibrasil.com.br/integracao-portais/portais-para-integracao) identifica VRSync para esse destino. Usamos o mesmo formato e os mesmos limites como proposta conservadora, ainda sem especificação oficial completa para este sistema próprio. Confirmar aceitação, limites, regras de exclusão e encaminhamento de contatos com o Buskaza.

O [plano de automação comercial](PLANO-AUTOMACAO-COMERCIAL.md) descreve as verificações operacionais antes de uma eventual publicação. Nenhum desses arquivos deve ser cadastrado ou enviado para teste externo nesta etapa.

## Teste local

Execute `node --import tsx scripts/test-portais.ts`. O ensaio usa dados sintéticos e simula o cancelamento de aprovações, sem banco ou rede. Com Python 3 disponível, o teste também usa a biblioteca padrão para interpretar os XMLs e conferir o conteúdo dos campos.
