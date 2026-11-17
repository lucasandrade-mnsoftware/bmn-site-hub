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

## Fontes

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
