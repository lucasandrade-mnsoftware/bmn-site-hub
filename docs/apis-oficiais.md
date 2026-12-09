# APIs oficiais de documentos fiscais

Pesquisa de novembro de 2026 para trocar o Zen pelas fontes oficiais. O código está
em `packages/dfe-client`. O que vem de **documento oficial** está separado do que
foi **observado por quem já integra** (fóruns, projetos abertos): o segundo grupo
precisa ser confirmado com o probe antes de ir para produção.

## Resumo

| Documento | Serviço oficial | Dá para usar? | Observação principal |
| --------- | --------------- | ------------- | -------------------- |
| NF-e (entrada) | NFeDistribuicaoDFe (SOAP, Ambiente Nacional) | Sim | Certificado do **cliente**. Vem só o resumo até a manifestação. |
| NF-e (saída) | NFeDistribuicaoDFe | Só via `autXML` | O emitente **não** recebe a própria NF-e. A BMN precisa constar no `autXML`. |
| CT-e | CTeDistribuicaoDFe (SOAP) | Sim | Para tomador, remetente, destinatário, expedidor, recebedor e `autXML`. |
| NFS-e | ADN do Sistema Nacional (REST) | Sim | Serve para emitidas **e** tomadas. Aceita procuração. |
| NFC-e | Nenhum | **Não** | Não passa pela distribuição. Fica no PDV do cliente ou no portal da UF. |
| CND | Nenhum | **Não** | Não há API pública (os portais usam captcha). |

## Em comum: certificado digital e mTLS

- Todos os serviços exigem TLS mútuo com certificado **ICP-Brasil** (A1, arquivo
  `.pfx`). O certificado identifica quem consulta.
- Os servidores usam certificados de CAs públicas (GlobalSign na SEFAZ, Let's
  Encrypt no ADN; conferido em 16/11/2026). O Node confia neles sem configuração
  extra.
- SEFAZ: o certificado precisa ter o **mesmo CNPJ base** (8 dígitos) do CNPJ
  consultado. Não existe procuração. O certificado da BMN só traz notas em que a
  BMN aparece (por exemplo, no `autXML`).
- ADN (NFS-e): mesmo CNPJ raiz, ou um CNPJ que tenha dado **procuração** ao
  certificado (observado: erro E2245 "Não há procuração...").

## NF-e: NFeDistribuicaoDFe

Fonte: NT 2014.002 v1.40 (jul/2026).

- **URL:** `https://www1.nfe.fazenda.gov.br/NFeDistribuicaoDFe/NFeDistribuicaoDFe.asmx`
  (homologação: `hom1`). É um único serviço nacional para todas as UFs.
- **Pedido:** `distDFeInt` versão 1.01, com `tpAmb`, `cUFAutor`, `CNPJ`/`CPF` e um destes:
  - `distNSU/ultNSU`: lote seguinte;
  - `consNSU/NSU`: um NSU específico;
  - `consChNFe/chNFe`: uma chave.
- **Resposta:** até 50 `docZip` por lote, em gzip e base64, cada um com `NSU` e `schema`:
  - `resNFe`: resumo;
  - `procNFe`: nota completa;
  - `resEvento`;
  - `procEventoNFe`.
- **Janela de 90 dias:** só ficam disponíveis os documentos recebidos pelo
  Ambiente Nacional nos últimos 90 dias. O histórico mais antigo não vem.
- **NSU sem retroativo:** o NSU só é gerado a partir do primeiro uso do serviço.
  Se o CNPJ ficar mais de 60 dias sem consultar, a geração para e não volta para
  trás. O primeiro acesso devolve 137 e os documentos começam a aparecer depois.
  Ou seja: **começar cedo e nunca ficar 60 dias parado**.
- **Consumo indevido (656):** bloqueia o CNPJ por 1 hora, e a contagem recomeça
  se houver nova tentativa antes disso. Ocorre quando:
  - se consulta de novo depois de `ultNSU == maxNSU` (ou de um 137) sem esperar 1 hora;
  - se pula a sequência do `ultNSU`;
  - se passa de 20 consultas por hora por chave ou NSU.

  Dois sistemas consultando o mesmo CNPJ (por exemplo, o ERP do cliente e o
  nosso) precisam seguir a **mesma** sequência, senão os dois levam 656.
- **Manifestação do destinatário:** quem recebe a nota vê só o `resNFe` até
  manifestar. "Ciência da Operação" (evento 210210) libera o XML completo. O
  evento é assinado (XML-DSig) e enviado ao NFeRecepcaoEvento do Ambiente
  Nacional. **Ainda não implementado.**
- **Quem recebe o quê:** a NF-e completa vai para destinatário, transportador e
  `autXML`. O emitente recebe só eventos (manifestação, fisco), não a própria nota.
- **CNPJ alfanumérico:** a v1.40 mudou o tipo do campo CNPJ de numérico para
  texto. O `@zen/shared` já valida esse formato.

## CT-e: CTeDistribuicaoDFe

Fonte: NT 2015.002 (portal do CT-e). Versão e URLs vêm de bibliotecas abertas
(sped-cte, Java "nfe" da wmixvideo) e precisam ser confirmadas no probe.

- **URL:** `https://www1.cte.fazenda.gov.br/CTeDistribuicaoDFe/CTeDistribuicaoDFe.asmx`.
- **Pedido:** mesmo leiaute `distDFeInt`, versão **1.00**, namespace
  `http://www.portalfiscal.inf.br/cte`, elemento `cteDadosMsg` e `cUFAutor`
  obrigatório. Não existe consulta por chave.
- **Regras de NSU e consumo indevido:** as mesmas da NF-e.

## NFS-e: ADN (Ambiente de Dados Nacional)

Fonte oficial: Manual dos Contribuintes – APIs do ADN, v1.0 (12/02/2026).

- **Endpoints:**
  - `GET /contribuintes/DFe/{NSU}`: documentos em que o contribuinte é emitente,
    tomador ou intermediário;
  - `GET /contribuintes/NFSe/{ChaveAcesso}/Eventos`: eventos de uma NFS-e.
- **Bases:**
  - `https://adn.nfse.gov.br` (produção);
  - `https://adn.producaorestrita.nfse.gov.br` (testes; o Swagger fica em
    `/contribuintes/docs/index.html` e também exige o certificado).

Observado por quem já integra (confirmar com o probe):

- desde 03/11/2026 o parâmetro `cnpjConsulta` (ou `cpfConsulta`) é obrigatório;
  sem ele o ADN responde 400 REJEICAO sem motivo;
- `?lote=true` traz até 50 documentos com NSU **maior** que o informado;
- a resposta é JSON com:
  - `StatusProcessamento` (`DOCUMENTOS_LOCALIZADOS`, `NENHUM_DOCUMENTO_LOCALIZADO`
    com HTTP 404, `REJEICAO` com HTTP 400);
  - `LoteDFe[]` com `NSU`, `ChaveAcesso`, `TipoDocumento`, `TipoEvento`,
    `ArquivoXml` (gzip e base64) e `DataHoraGeracao`;
  - `Erros[]` com `Codigo`, `Descricao` e `Complemento`;
- o cancelamento chega como um documento de evento separado.

**Cobertura:**

- Recife usa o Emissor Nacional de forma exclusiva desde 01/01/2026 (Portaria
  SEFIN 42/2025; Portaria 12/2026). As notas de prestadores do Recife estão no ADN.
- Outros municípios dos clientes (Olinda, Jaboatão, Paulista, Marília...) ainda
  precisam ser conferidos. Um município fora do convênio pode não enviar as notas
  ao ADN.

## NFC-e

Não há serviço nacional de distribuição: o consumidor não tem CNPJ de destino, e a
NFC-e não passa pelo NFeDistribuicaoDFe. As opções reais são:

- o XML que o PDV/ERP do cliente já guarda (o caminho mais comum);
- o portal da SEFAZ da UF, que varia por estado e às vezes não oferece download.

Por isso a NFC-e ficou fora do `dfe-client`.

### Como o Zen captura NFC-e (documentação oficial, consultada em 23/11/2026)

Só o **Novo Zen** captura NFC-e, e só pelo "DF-e Estadual" (portal ou webservice de cada
SEFAZ). Página "DFe Estadual" e uma página por estado em
`docs.questor.com.br/pt-br/Produtos/Questor_NovoZen/q-drive/dfe-novozen/`:

| UF | Método (como a Questor descreve) | Credencial |
| -- | -------------------------------- | ---------- |
| DF | Raspagem do site (Agência Net) | certificado da empresa ou com procuração |
| GO | Raspagem do site | usuário e senha do contador |
| RJ | Raspagem do site (Fisco Fácil, extração assíncrona, 10 dias de atraso) | certificado do contador com procuração na SEFAZ-RJ, ou da empresa |
| RS | **Webservice oficial** "Download XML para Contabilistas", por NSU | e-CPF do contador autorizado no e-CAC RS |
| SC | **Webservice oficial** `DistribuicaoNfceDownload.asmx` (`nfceDownloadContab`), por NSU | certificado do contabilista, vínculo no S@T e procuração no DTEC |
| SP | **Webservice** da SEFAZ-SP, por NSU | e-CNPJ da própria empresa |

- **Pernambuco não está na lista**: o Zen não captura NFC-e de PE pela SEFAZ.
- Para volume alto, a própria Questor recomenda o **Questor Connect** lendo a pasta do
  sistema de caixa do cliente; e há importação manual de XML (até 20 mil por vez no Novo Zen).
- **SEFAZ-PE:** o download existe só no portal e-Fisco (Tributário → Notas Fiscais →
  Documentos Fiscais Eletrônicos → Download de NFC-e), com certificado da empresa ou do
  contador (e-CPF) cadastrado. Não achamos webservice. Automatizar seria raspagem do
  portal, como o Zen faz em DF, GO e RJ.
- Na mesma documentação do Novo Zen, a captura de **NFS-e Nacional aceita certificado de
  terceiro com procuração eletrônica** ("Solicite que a empresa cadastre a procuração
  eletrônica para o serviço da NFS-e ao titular do certificado"), e o CT-e nacional
  aceita "certificado por procuração/outorga (vinculado à contabilidade)".

## Convivência com o Zen (Q-Drive)

Confirmado em produção em 16/11/2026:

- **NFS-e no ADN:** um CNPJ que está no Q-Drive trouxe 50 documentos (NFS-e e
  cancelamentos) sem conflito com o Zen.
- **NF-e com o certificado do mesmo CNPJ:** a SEFAZ respondeu 656 com
  `ultNSU 4358`, o ponto em que o Q-Drive estava. O marcador (NSU) é **um por
  CNPJ**, então só um sistema pode consumir a distribuição de cada CNPJ.

| Fonte | Conflita com o Q-Drive? |
| ----- | ----------------------- |
| NFS-e (ADN) | Não |
| NF-e/CT-e de saída via `autXML` (consulta pelo CNPJ da BMN) | Não, a menos que a própria BMN esteja no Q-Drive |
| NF-e/CT-e de entrada pelo certificado do cliente | **Sim** |

Plano de transição:

1. NFS-e pelo ADN desde já.
2. Saídas pelo `autXML` da BMN.
3. Entradas de NF-e/CT-e lidas da API do Zen (`zen-client`) enquanto o cliente
   estiver no Q-Drive.
4. Ao migrar um cliente, desligar a captura do Q-Drive dele. O nosso sistema
   continua do `ultNSU` em que o Zen parou (a rejeição 656 informa esse número).

Nunca continue do `ultNSU` de outro sistema enquanto ele estiver ativo: avançar o
cursor tira o outro da sequência, e quem passa a levar 656 é ele.

## Como o Questor faz (documentação oficial, consultada em 17/11/2026)

Fonte: `docs.questor.com.br` (Questor Connect até a versão 25.12.1.0 e módulo Q-Drive).

**Q-Drive (nuvem do Zen)**
- Distribuição oficial com o certificado A1 **da própria empresa**, uma vez por dia
  a partir da meia-noite. Quem recebe 656 é tentado de novo às 02h, 06h, 10h, 14h,
  18h e 21h. Avisa: "Clientes que utilizam outros sistemas de captura em paralelo
  [...] podem ter rejeições".
- "Documentos emitidos pela própria empresa não estarão disponíveis para consulta."
- **Saídas:** "é necessário que a tag AUTXML esteja configurada no sistema emissor
  de notas do cliente", com o CNPJ do escritório. O escritório é cadastrado como
  empresa no Zen e configurado no Q-Drive.
- **CT-e:** só quando a empresa é a tomadora.
- **NFS-e Nacional:** certificado da própria empresa ou da mesma raiz; "Não é
  permitido utilizar certificado do contador". Recomenda ativar para todas as
  empresas, inclusive as que só tomam serviço.

**Questor Connect (programa de Windows)**
- "aplicativo instalado na máquina do cliente", licenciado no CNPJ da contabilidade.
- Três formas de captura:
  1. distribuição pelo NSU com o certificado (A1 ou A3), igual ao Q-Drive;
  2. **pasta do ERP**: lê os XMLs salvos numa pasta e aceita o arquivo se tiver
     `chNFe` (cobre NF-e, CT-e, CT-e OS, CF-e e **NFC-e**);
  3. **captura por chave** no site da Receita, com certificado e captcha, que pode
     ser quebrado por serviço pago (AntiCaptcha/DeathByCaptcha).
- Saídas pelo portal: "Sim, porém essas notas precisam possuir a tag Autxml [...]
  o CNPJ preenchido nessa tag não pode ser o mesmo do emissor".
- Para não haver captura em paralelo, reativar o Q-Drive desativa a empresa no Connect.

Para nós: o `autXML` com o CNPJ da BMN é o mesmo caminho que a Questor documenta
para as saídas. A NFC-e só aparece no Zen pela pasta do ERP, ou seja, pelo
computador do cliente. Não vamos copiar a quebra de captcha.

## Parcelamentos: Integra Contador (SERPRO)

Documentação oficial no API Center do SERPRO (páginas de 10/04 a 15/10/2026, lidas em
17/11/2026). Código em `packages/dfe-client/src/integra.ts` e `parcelamentos.ts`.

- **Cobertura:** só os parcelamentos do Simples Nacional e do MEI: PARCSN, PARCSN-ESP,
  PERTSN, RELPSN, PARCMEI, PARCMEI-ESP, PERTMEI, RELPMEI (em produção desde 11/11/2024).
  **Não há PGFN** (Regularize, SISPAR, transação) nem parcelamento da Receita fora do
  Simples: o catálogo não tem nenhum serviço deles. PARC-PAEX e PARC-SIPADE estão "Em
  prospecção". Débito do Simples já inscrito em dívida ativa é parcelado na PGFN e não
  aparece no PARCSN.
- **Serviços por sistema** (prefixo 16 a 23, na ordem acima): `GERARDAS{p}1` (Emitir),
  `PARCELASPARAGERAR{p}2`, `PEDIDOSPARC{p}3`, `OBTERPARC{p}4`, `DETPAGTOPARC{p}5`.
  `versaoSistema` "1.0" em todos. O contribuinte tem que ser CNPJ (tipo 2).
- **Contrato:** Loja Serpro com o e-CNPJ do escritório → consumer key/secret na Área do
  Cliente. Cada cliente dá procuração no e-CAC ao escritório; sem ela, 403
  `AcessoNegado-ICGERENCIADOR-022`. Com isso, o certificado é **só o da BMN**.
- **Autenticação:** `POST https://autenticacao.sapi.serpro.gov.br/authenticate` com mTLS
  (o mesmo e-CNPJ do contrato), `Authorization: Basic base64(key:secret)`,
  `Role-Type: TERCEIROS`, `grant_type=client_credentials`. Volta `access_token` e
  `jwt_token` (os dois vão em cada chamada) e `expires_in`. Expirou → 401.
- **Chamada:** `POST https://gateway.apiserpro.serpro.gov.br/integra-contador/v1/Consultar`
  (ou `/Emitir`), corpo com `contratante`, `autorPedidoDados`, `contribuinte` e
  `pedidoDados`; `dados` é JSON serializado dentro do JSON.
- **Cobrança:** não são cobrados 204, 304, 400, 401, 404, 429, 500, 503, 504 nem
  `/Apoiar` e `/Monitorar`. O preço não está na documentação técnica (ver a loja).
  Por isso o sync só detalha (OBTERPARC) os parcelamentos ativos.
- **Limites:** gateway corta em 30 s (504, que não quer dizer que falhou). Existe 429,
  sem limite publicado.
- **Situações:** a documentação não lista. Vistas no trial: "Em parcelamento",
  "Encerrado a Pedido do Contribuinte", "Encerrado Pedido do Contribuinte",
  "Encerrado por Rescisão". O painel trata como ativo o que não começa com "Encerrado".
- **Emissão do DAS:** com 7 ou mais parcelas em aberto, a API recusa
  (`EntradaIncorreta-PARCSN-ER_N015`, HTTP 400) e a guia só sai pelo portal.

Conferido no **trial** (`integra-contador-trial/v1`, token público da documentação, sem
certificado, contribuinte `00000000000000`), nos 8 sistemas, em 17/11/2026:

- `status` do envelope vem como **texto** ("200"), não Número como diz a documentação;
- PEDIDOSPARC tem o mesmo formato nos 8; o detalhe muda por sistema (PERTMEI tem
  `consolidacoesRestanteDivida`, RELPMEI `alteracoesDividas` no plural), mas
  `demonstrativoPagamentos` é igual em todos;
- PARCELASPARAGERAR devolve `listaParcelas` (a documentação diz `listaParcela`);
- o exemplo de OBTERPARC da documentação é JSON inválido; o trial devolve JSON correto;
- chamadas seguidas no trial deram 429: o client espera entre chamadas.

Ainda não visto em produção: a resposta de PEDIDOSPARC para quem não tem parcelamento
na modalidade (o client trata `dados` vazio e respostas só com `Aviso-*` como lista vazia).

## Simples Nacional: PGDAS-D no Integra Contador

Pesquisa de 19/11/2026. Código em `packages/dfe-client/src/pgdasd.ts`.

**O que o painel faz (decisão: consultar e calcular, sem transmitir):**

| Serviço | Endpoint | Uso no painel |
| ------- | -------- | ------------- |
| `CONSDECLARACAO13` | Consultar | `sync:simples`: declarações e DAS do ano (1 consulta por cliente e ano) |
| `CONSULTIMADECREC14` | Consultar | PDF da declaração e do recibo do mês |
| `CONSEXTRATO16` | Consultar | PDF do extrato de um DAS |
| `GERARDAS12` | Emitir | PDF do DAS de um mês já declarado (botão por cliente) |
| `TRANSDECLARACAO11` | Declarar | **só simulação**, com `indicadorTransmissao: false` |

- **Trava contra transmissão:** `ClienteIntegra.simular` recusa, sem chamar a Receita,
  qualquer pedido que não traga `indicadorTransmissao: false`. A API não aceita esse
  campo do navegador (é descartado) e sempre monta o pedido com `false`.
- **Cálculo:** regime de competência; receita por atividade (tabela oficial de 43
  atividades) e por estabelecimento; folha de salários opcional (obrigatória a partir do
  período 2026-11, segundo a documentação). Isenções, reduções, valores fixos de
  ICMS/ISS, regime de caixa e não optante ficam de fora.
- **Diferenças entre a documentação e o trial:** a raiz da consulta anual vem
  `anocalendario`; a data do DAS vem `datahoraEmissaoDas` e as datas como texto; a
  malha vem `""` fora da malha; o GERARDAS devolve `detalhamentoDas`. O código aceita
  as duas grafias.
- **O trial ignora `indicadorTransmissao: false`** e devolve uma "transmissão" pronta
  (com número de declaração). A resposta real da simulação só se confirma em produção.
  Se a produção devolver número de declaração, a API mostra um aviso em destaque.
- **Estado do mês no quadro:** pago, sem DAS pago (inclui mês sem imposto), em malha
  (liberada não conta), atrasada (sem declaração após o dia 20 do mês seguinte, ou o próximo
  dia útil: fins de semana e feriados nacionais), a declarar, futuro.

## Certidões (CND): pesquisa de 23/11/2026

| Certidão | API oficial? | Observação |
| -------- | ------------ | ---------- |
| **Federal (RFB/PGFN)** | **Sim: Consulta CND (SERPRO)** | Produto separado do Integra Contador, na Loja SERPRO, para empresas de qualquer porte; chaves próprias. Devolve a certidão válida mais recente (status 1) ou emite uma nova (status 2, 180 dias de validade), com o PDF em base64. Status 3/4: não emitida (pendência ou situação cadastral). Status 7 + `Chave`: em processamento, consultar de novo. Só 200 e 201 são cobrados. Não exige procuração (a certidão é pública). Preço por faixa de volume (contrato público de 2024: de R$ 0,84 a R$ 0,24 por consulta). Tem ambiente de demonstração gratuito. |
| Federal: situação fiscal | Sim: SITFIS (Integra Contador) | Relatório de pendências RFB/PGFN, não é a certidão. Exige procuração. |
| FGTS (CRF, Caixa) | Não encontrada | Consulta pública com captcha; o manual da Caixa v19 cita um serviço no Conectividade Social (não verificado). |
| Trabalhista (CNDT, TST) | Não encontrada | Emissão gratuita no site do TST. |
| Estadual (SEFAZ-PE) | Não encontrada | Emissão online no e-Fisco / PE.GOV. |
| Municipal (Recife) | Não encontrada | Emissão online no Recife em Dia. |

Para as que não têm API, existem intermediários pagos que automatizam os sites
(InfoSimples tem CRF/FGTS, CNDT, SEFAZ-PE e Prefeitura do Recife; outros: DirectD,
FiscalAPI, Netrin, Sintegrapi). É o mesmo modelo do Zen ("Automático" = robô).
O próprio SERPRO publicou que acesso robotizado a dados públicos é arriscado.

## FGTS Digital

Não há API oficial: o manual do FGTS Digital (v1.60, mai/2026) só tem webservice do
eSocial, e a guia não passa pelo Integra Contador. As opções são automatizar o portal
(robô próprio ou o serviço pago da InfoSimples, que exige mandar o certificado e a
senha a cada chamada) ou controle manual. Decisão: ver depois.

## Tarefas do escritório (inspirado no Tareffa)

O Tareffa (Ottimizza, parceiro oficial da Questor) gera os serviços de cada cliente no mês,
com agenda por colaborador, checklist, dashboard, baixa automática (um robô lê as guias em
PDF geradas pelo Questor numa pasta, identifica empresa e guia, dá baixa e envia ao
cliente) e envio por WhatsApp/e-mail com rastreio de download.

No painel (etapa 1, nov/2026): catálogo de serviços com prazo e checklist, equipe,
atribuição cliente × serviço com responsável, geração mensal, agenda com filtros e
indicadores, e baixa automática pela Receita (PGDAS-D declarado, DAS pago). Próximas
etapas: leitura das guias em PDF (como o robô do Tareffa), envio ao cliente e login.

## Cadastro de clientes: consulta de CNPJ

O cadastro é do painel; o Zen só completa campos vazios. Ao digitar o CNPJ, o painel busca
os dados públicos (razão social, fantasia, endereço, CNAE, situação, abertura, opção pelo
Simples/MEI e forma de tributação por ano) e preenche o formulário, que continua editável.

- Hoje: BrasilAPI (`https://brasilapi.com.br/api/cnpj/v1/{cnpj}`), gratuita, sem chave,
  espelho dos dados abertos da Receita (atualização mensal; pode atrasar). 404 = CNPJ
  inexistente. Só o CNPJ sai do painel.
- Depois: Consulta CNPJ do SERPRO (contratada, por consulta), como outra `FonteCnpj`.
- O regime é sugestão: Simples/MEI pela opção vigente; senão a forma de tributação do ano
  mais recente, que costuma vir com atraso (confira antes de salvar).
- Inscrições estadual e municipal não vêm da Receita: digitação (ou Zen).

## Decisões em aberto

1. **De quem são os certificados?**
   - *Opção A:* A1 de cada cliente, guardado cifrado. Cobre entradas de NF-e/CT-e
     e NFS-e. É o que mais traz dado, mas a BMN passa a guardar chaves privadas
     de clientes.
   - *Opção B:* e-CNPJ da BMN com `autXML` (saídas de NF-e/CT-e, se o emissor
     incluir a BMN) e procuração no ADN (NFS-e).
   - Na prática: B para NFS-e, e A só para quem precisa do controle de entradas.
2. **Manifestação automática** ("Ciência da Operação") para baixar o XML completo
   das entradas. É um evento oficial registrado em nome do cliente; precisa de
   autorização explícita.
3. **NFC-e e CND:** manter o Zen para essas duas, buscar outra fonte, ou tirá-las
   do dashboard.
4. **Histórico:** as APIs oficiais só dão 90 dias para trás (NF-e/CT-e). O
   histórico anterior teria que vir do Zen ou de importação de XML.
5. **Parcelamentos da PGFN:** o Integra Contador não tem. O SITFIS (relatório de
   situação fiscal, em PDF) mostra as inscrições em dívida ativa, mas não as parcelas.
6. **Integra Contador em produção:** contratar na Loja Serpro, colher as procurações
   no e-CAC e definir em quais modalidades consultar cada cliente (cada consulta é cobrada).

## Fontes

- [SERPRO – API Consulta CND (documentação)](https://apicenter.estaleiro.serpro.gov.br/documentacao/consulta-cnd/)
- [SERPRO – Consulta CND: tipos retornados](https://apicenter.estaleiro.serpro.gov.br/documentacao/consulta-cnd/pt/tipos_retornados/)
- [Loja SERPRO – Consulta CND](https://www.loja.serpro.gov.br/consultacnd)
- [Contrato público com preços da Consulta CND (2024)](https://www.fomento.pr.gov.br/sites/default/arquivos_restritos/files/documento/2024-09/Inexigibilidade_02_24_Contrato_12_24_Consulta_CND_SERPRO.pdf)

- [Integra Contador – PGDAS-D: gerar DAS](https://apicenter.estaleiro.serpro.gov.br/documentacao/api-integra-contador/pt/solucoes/integra-sn/pgdasd/servicos/gerar_das/)
- [Integra Contador – PGDAS-D: entregar declaração (entrada)](https://apicenter.estaleiro.serpro.gov.br/documentacao/api-integra-contador/pt/solucoes/integra-sn/pgdasd/servicos/entregar_declaracao_mensal_entrada/)
- [Integra Contador – PGDAS-D: dados de domínio](https://apicenter.estaleiro.serpro.gov.br/documentacao/api-integra-contador/pt/solucoes/integra-sn/pgdasd/dados_de_dominio/)
- [Manual de Orientação do FGTS Digital v1.60](https://www.gov.br/trabalho-e-emprego/pt-br/servicos/empregador/fgtsdigital/manual-e-documentacao-tecnica/manual-de-orientacao-do-fgts-digital-versao-1-60-05-05-2026.pdf)
- [InfoSimples – FGTS / Emissão de Guia Rápida](https://infosimples.com/consultas/fgts-guia-rapida/)

- [NT 2014.002 v1.40 – NFeDistribuicaoDFe (CNPJ alfanumérico)](https://www.reformatributaria.com/wp-content/uploads/2026/07/NT2014.002_v1.40-WsNFeDistribuicaoDFe-CNPJ-alfa.pdf)
- [Portal da NF-e – NT 2014.002](https://www.nfe.fazenda.gov.br/portal/exibirArquivo.aspx?conteudo=wLVBlKchUb4%3D)
- [NT 2015.002 – CTeDistribuicaoDFe](https://www.cte.fazenda.gov.br/portal/exibirArquivo.aspx?conteudo=%2FVPENnM7j8s%3D)
- [Manual dos Contribuintes – APIs do ADN (gov.br)](https://www.gov.br/nfse/pt-br/biblioteca/documentacao-tecnica/documentacao-atual/manual-contribuintes-apis-adn-sistema-nacional-nfse.pdf)
- [iurijw/download-nfse-nacional (cliente aberto do ADN)](https://github.com/iurijw/download-nfse-nacional)
- [Fórum ACBr – API do ADN](https://www.projetoacbr.com.br/forum/topic/74320-acesso-%C3%A0-api-para-baixar-as-nfs-e-nacional-adn/)
- [stoix-dev/sefaz-webservices-postman](https://github.com/stoix-dev/sefaz-webservices-postman)
- [sped-cte PR #131 – CTeDistribuicaoDFe](https://github.com/nfephp-org/sped-cte/pull/131/files)
- [Portaria SEFIN Recife nº 42/2025](https://www.legisweb.com.br/legislacao/?id=484107)
- [TOTVS – cronograma da NFS-e Nacional no Recife](https://www.totvs.com/blog/fiscal-clientes/nfs-e-nacional-recife-define-cronograma-para-adocao-obrigatoria/)
- [Tecnospeed – regras de consumo indevido](https://atendimento.tecnospeed.com.br/hc/pt-br/articles/10794811536791-Distribui%C3%A7%C3%A3o-DFe-Regras-para-a-sincroniza%C3%A7%C3%A3o-de-NFe-e-causas-de-uso-indevido)
- [Guia de NFC-e modelo 65 (sem DistDFe)](https://dfedigital.com.br/blog/guia-nfc-e-modelo-65)
- [Integra Contador – documentação (SERPRO)](https://apicenter.estaleiro.serpro.gov.br/documentacao/api-integra-contador/)
- [Integra Contador – catálogo de serviços](https://apicenter.estaleiro.serpro.gov.br/documentacao/api-integra-contador/pt/catalogo_de_servicos/)
- [Integra Contador – como autenticar](https://apicenter.estaleiro.serpro.gov.br/documentacao/api-integra-contador/pt/quick_start/)
- [Integra Contador – códigos de retorno](https://apicenter.estaleiro.serpro.gov.br/documentacao/api-integra-contador/pt/codigos_retorno/)
- [SERPRO – lançamento do Integra Parcelamento (2024)](https://www.serpro.gov.br/menu/noticias/noticias-2024/integra-parcelamento)
