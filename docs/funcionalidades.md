# Funcionalidades (detalhe)

Detalhe de cada processo, formatos confirmados e decisões. Saiu do CLAUDE.md para ele ficar
curto; as regras que não podem ser quebradas continuam lá.

## Integra Contador, Simples, MEI, DCTFWeb, FGTS, PGFN, CND, tarefas

- `src/integra.ts` + `src/parcelamentos.ts`: Integra Contador. Certificado e
  contrato são do **escritório** (e-CNPJ da BMN); cada cliente dá procuração no e-CAC.
  Só Simples Nacional e MEI (8 modalidades); PGFN não existe na API. Consulta respondida
  é cobrada: o sync lista os pedidos e só detalha os ativos. Schemas estritos nos campos
  comuns; a consolidação, que muda por modalidade, vai crua para `parcelamentos.detalhe`.
  O trial (`--trial`) é público, sem certificado, e só responde para `00000000000000`.
- `src/pgdasd.ts`: PGDAS-D (Simples Nacional) no Integra. Consulta declarações/DAS do
  ano, PDFs (declaração, recibo, extrato), gera DAS e **simula** o cálculo. O sistema
  **nunca transmite declaração**: o cálculo usa `ClienteIntegra.simular`, que recusa
  (sem chamar a Receita) qualquer pedido sem `indicadorTransmissao: false`. O trial
  devolve respostas fixas (até no cálculo) e usa `00000000000100` para DAS/declaração;
  campos reais diferem da documentação (`anocalendario`, `datahoraEmissaoDas`,
  `detalhamentoDas`).
- Simples no painel: `/simples` (quadro clientes × meses) e `/simples/[cnpj]` (meses,
  PDFs, calculadora; botão "Atualizar da Receita" = `POST /simples/:cnpj/atualizar { ano }`, mesma consulta do
  `sync:simples`; `gravarSimples`/`operacoesParaLinhas` moram no `@zen/db`). As rotas POST da API só chamam o Integra depois de conferir no
  banco (cliente consultado, mês declarado, DAS do cliente). Estado do mês em
  `shared/src/simples.ts` (`estadoMesSimples`; prazo: dia 20 do mês seguinte ou o próximo dia
  útil, com feriados nacionais de `shared/src/feriados.ts`). Na página do cliente, a situação
  separa pago, pendente (no prazo), DAS vencido, sem declaração e malha; mês declarado sem DAS pago que está na consolidação
  (`detalhesConsolidacao`) de um parcelamento do Simples em vigor (não "não validado") vira **parcelado** e conta como em dia
  (`periodosParcelados` na API; estado `parcelado` no shared); mês declarado **sem valor devido** (débito 0,00) vira `sem-valor`
  (em dia), gravado em `simples_sem_valor` quando o "Gerar DAS" recebe o E0139 ou quando a Declaração baixada tem o Total do
  Débito Declarado 0,00 (`totalDebitoDeclaracaoPgdas`); a consulta das declarações não traz valores; o faturamento vem da
  soma das notas de saída (`GET /simples/:cnpj/faturamento`), ainda sem a receita declarada. **Recolhimento**: o mesmo
  endpoint traz `recolhimento` (DAS pagos por período de apuração, tabela `pagamentos`), e os gráficos alternam
  Faturamento | Recolhimento. Pagamentos vêm do **PAGTOWEB** (`consultarPagamentos`, PAGAMENTOS71, cobrado, páginas de 100;
  procuração do serviço 00004), na sincronização quando o cliente é do Simples e em `pnpm --filter @zen/ingest sync:pagamentos
  --cnpj <CNPJ>`; formato confirmado em produção (23/12/2026): o tipo vem por extenso, então o DAS do Simples é a **receita 3333**; o
  documento cru fica em `pagamentos.detalhe`.
- Guias do MEI (`src/pgmei.ts`, PGMEI no Integra): `gerarDasMei` (GERARDASPDF21, endpoint **Emitir**,
  `periodoApuracao` AAAAMM; formato confirmado no trial, contribuinte `00000000000100`). Cobrado; o PGMEI não
  informa pagamento. `consultarDividaAtivaMei` (DIVIDAATIVA24, endpoint **Consultar**, `anoCalendario` em texto;
  no trial só responde para `00000000000100`, com dados fixos) grava em `dividas_mei`. Painel: menu **Guias**
  (Simples Nacional, MEI) e menu **Parcelamentos** (`/parcelamentos/simples` e `/parcelamentos/mei`, pelas
  modalidades: `grupoParcelamento` em `shared/src/parcelamento.ts`); `/mei` lista clientes de regime `mei`,
  `/mei/[cnpj]` gera o DAS (`POST /mei/:cnpj/das`, só para regime MEI) e mostra o histórico.
  Meses pagos do MEI (o PGMEI não informa pagamento): tenta gerar o DAS de cada um dos 12 meses anteriores
  (`consultarMesesMei`, 12 emissões cobradas): veio DAS = aberto; sem DAS com "não optante" = fora do SIMEI (não
  aparece); sem DAS por outro motivo = pago (`situacaoMesMei`, shared). Situação do MEI (lista `/mei`, Dashboard e painel
  do cliente) pelos meses: nenhum DAS vencido sem pagamento = em dia; um = pendente; mais de um ou dívida ativa = atenção;
  sem meses consultados = sem dados (gerar o DAS não conta como em dia). Grava em `mei_meses`; roda na cascata do cadastro
  (cliente MEI) e no botão "Atualizar 12 meses" (`POST /mei/:cnpj/meses`); o painel do cliente usa nas barras. PAGTOWEB para
  o MEI fica pendente: o código de receita do DAS-MEI não foi confirmado (os MEIs testados não tinham o serviço 00004 na
  procuração ou não pagavam DAS).
- **Tabela `guias`** (única para toda guia emitida; `registrarGuia`/`listarGuias` em `packages/db/src/guias.ts`):
  `tipo` das_simples | das_mei | parcelamento_simples | parcelamento_mei | dctfweb; `sistema` (modalidade) só em
  parcelamento, coerente com o tipo (check no banco); `origem` painel | envio. Registrada no DAS do Simples, no DAS-MEI,
  na guia de parcela do painel, no envio do dia 10 e na guia da DCTFWeb. O PDF não é guardado; nada diz se foi paga.
- **DCTFWeb previdenciária** (`src/dctfweb.ts`; formato confirmado no trial, contribuinte `00000000000000`, mês 2027-11):
  `consultarReciboDctfweb` (CONSRECIBO32, Consultar) e `gerarGuiaDctfweb` (GERARGUIA31, Emitir; vinda do eSocial é o
  DAE, que inclui o FGTS), `dados: { categoria: "GERAL_MENSAL", anoPA, mesPA }`; guia separada por origem com `idsSistemaOrigem` (1 eSocial, 5 Sero, 6 Reinf CP, 7 Reinf RET, 8 MIT;
  `ORIGENS_DCTFWEB` no shared; escolhida no painel, nenhuma = todas; gravada em `guias.detalhe.origens`; sem filtro por
  código de receita). Valor de cada origem: relatório da declaração completa (CONSDECCOMPLETA33, cobrado), consultado
  **junto de todo recibo** (botão Recibo, o recibo do Gerar guia e os 12 meses da sincronização; `detalharMes`, falha não derruba o recibo) e
  pelo link na tela para mês já com recibo; o PDF só desce com a caixinha "Baixar detalhamento nesta máquina" (localStorage); `lerPdfDeclaracaoCompletaDctfweb`) grava os débitos por código de receita em
  `dctfweb_meses.detalhe.debitos`; a origem sai do código (`origemDaReceitaDctfweb`, o relatório não a traz; desconhecido
  = "outros", sem chute). Layout confirmado em produção (21/12/2026). A API **só devolve PDF**: sem valores
  nem vencimento em campos (o XML, CONSXMLDECLARACAO38, o trial recusa). Da **guia**, número, vencimento, pagar até e
  valores saem do texto do PDF (`lerPdfGuiaDctfweb` em `dctfweb-pdf.ts`, unpdf, regras fixas; principal/multa/juros pela
  soma da composição conferida com o total; falhou = nulos e a guia sai igual). Do **recibo**, débitos apurados, saldo a
  pagar, tributos, retificadora, nº e data da transmissão (`lerPdfReciboDctfweb`) vão para `dctfweb_meses`. "Gerar guia"
  consulta o recibo antes (sem recibo não emite) e pula essa consulta se o mês já está declarado. Recibo existir = mês declarado
  (`dctfweb_meses`, `gravarMesDctfweb`). Declaração mais recente aberta e não transmitida: HTTP 400
  `...-DCTFWEB-MG10` "Em Andamento" (visto em produção; `ehDeclaracaoEmAndamento`), gravado com o aviso padrão
  `AVISO_DCTFWEB_EM_ANDAMENTO` → situação `em_andamento` (`situacaoMesDctfweb`, shared). Cliente sem procuração no
  e-CAC: HTTP 403 `AcessoNegado-ICGERENCIADOR-022` (`ehSemProcuracao`) → `AVISO_DCTFWEB_SEM_PROCURACAO`, situação
  `sem_procuracao` (também reconhece o texto cru gravado antes). Recusa da Receita sai como **422**, não 502
  (`responderErroIntegra`): proxies tratam 502 como "servidor fora" e a mensagem não chegava à tela. **Transmissão** (só a DCTFWeb, só admin, com o CNPJ digitado como confirmação; `POST /dctfweb/:cnpj/transmitir`):
  `transmitirDeclaracaoDctfweb` baixa o XML (CONSXMLDECLARACAO38), assina com o e-CNPJ do escritório (`assinarXmlDctfweb`,
  xml-crypto: enveloped, RSA-SHA256, C14N; o XML fica idêntico) e envia por `ClienteIntegra.transmitirDctfweb` (endpoint
  Declarar, sem nova tentativa, recusa qualquer outro serviço). Funcionou de verdade em 22/12/2026 (assinado com o e-CNPJ
  do escritório). O PGDAS-D continua nunca transmitindo (`simular`). **Pagamento da guia** (PAGTOWEB): receita **1410** (ou 4444) com
  desmembramento em CP é a guia da DCTFWeb paga; 4444 só com 5440 é a multa MAED (`ehPagamentoDctfweb`, shared; confirmado
  23/12/2026). `MesDctfweb.pago` soma por mês de apuração (o 13º vem em guia separada); a página do cliente mostra "Paga".
  A sincronização consulta os pagamentos uma vez para quem é do Simples ou tem funcionários. Painel: Guias → DCTFWeb
  (`/dctfweb`: clientes com "Tem funcionários"; `/dctfweb/[cnpj]`: Recibo e Gerar guia, cobrados). Sincronização do
  cadastro: recibos dos **12 meses anteriores** (um por mês; para em erro temporário ou sem procuração) para quem tem funcionários, paralelo à cascata. O **MIT** (IRPJ, CSLL, PIS,
  COFINS do Presumido/Real) fica para a próxima etapa; a guia em andamento (GERARGUIAANDAMENTO313) não foi incluída.
- **FGTS Digital (GFD)**: não há API (nem no SERPRO); `apps/ingest/src/fgts/` usa **Playwright** headless no portal.
  `emitirGuiasFgts(deps, cnpjs, "MM/AAAA")` devolve uma linha por guia (cnpj, razão social, competência, tipo,
  vencimento, valor, PDF, `via` PROCURACAO|ECNPJ, status EMITIDA | SEM DEBITO | SEM PROCURACAO | CERTIFICADO VENCIDO |
  LOGIN BLOQUEADO | ERRO). Login gov.br pelo `.pfx` no contexto (`clientCertificates`, origem
  `certificado.sso.acesso.gov.br`; PFX antigo RC2/3DES vira PEM em memória com node-forge, `prepararCertificado`).
  Certificado do escritório primeiro (Trocar Perfil → Procurador); se a troca falhar, o e-CNPJ da empresa em contexto
  separado. Só role/label/texto (ids mudam). CAPTCHA = LOGIN BLOQUEADO (não contorna), exceto com `PGFN_TELA_WS`: janela visível na tela do servidor, modal do noVNC em `/fgts/[cnpj]` enquanto `rodando`, e o robô espera até 15 min a pessoa resolver. SEM DEBITO só com a frase
  explícita; sessão que cai loga de novo (até 2x). Guia já registrada em `guias` (tipo `fgts`, `detalhe.tipoGuia`, mesmo
  vencimento) não é reemitida. PDF por download, aba (http/blob) ou embutido (`emitirBloco`, validado com `%PDF`;
  simulado localmente nos três casos). Erro: screenshot + HTML em `fgts-guias/evidencias` (fora do git, dados de
  clientes). Comando: `pnpm --filter @zen/ingest fgts:guias --cnpj <CNPJ> --competencia MM/AAAA` (precisa do Chromium:
  `pnpm --filter @zen/ingest exec playwright install chromium`). **Painel**: Guias → FGTS (`/fgts`, `/fgts/[cnpj]`):
  `POST /fgts/:cnpj/emitir` só grava em `fgts_emissoes` (na_fila) e publica na fila `fgts-guias` (pg-boss, sem nova
  tentativa); o **worker** roda o robô (`processarPedidoFgts`), grava as linhas e guarda cada PDF em `guias_pdf`
  (só o FGTS guarda PDF: sai depois, no worker); o painel atualiza sozinho a cada 5 s e baixa por
  `GET /fgts/guias/:id/pdf`. **Navegador**: serviço próprio no Easypanel com a imagem oficial do Playwright **na mesma
  versão** (1.65.1) rodando `run-server`, só na rede interna; o worker conecta por `PLAYWRIGHT_WS`
  (`chromium.connect`; o browserless/CDP não serve: não aceita `clientCertificates`). Sem `PLAYWRIGHT_WS`, abre o
  Chromium local. O `Dockerfile` da api/worker não leva navegador.
- **Parcelamentos da PGFN** (sem API; captcha no portal): `/parcelamentos/pgfn` cadastra o parcelamento (`pgfn_parcelamentos`) e
  "Gerar guia" grava em `pgfn_emissoes` e publica na fila `pgfn-parcela`. Só o worker **local** com `PGFN_ROBO_LOCAL=1` consome:
  abre o SISPAR numa janela **visível** (`apps/ingest/src/pgfn/janela.ts`, perfil em `.pgfn-navegador/`), mostra os dados
  numa faixa, preenche CNPJ/número e espera a pessoa marcar o captcha (15 min); depois o robô clica em Consultar, acha a
  linha do mês na tabela de prestações (Data Vencimento Prestação), clica na borracha se houver o aviso e na impressora. O PDF vai
  pelo `Armazenamento` (`packages/db/src/arquivos.ts`: `local` = caminho absoluto em `parcelamento/`; `r2` = chave no bucket, a
  implementar, `ARMAZENAMENTO=r2`) e `pgfn_emissoes` guarda `armazenamento` + `arquivo`; o painel baixa por `GET /pgfn/emissoes/:id/pdf`. "Gerar e enviar todas do mês" (`POST /pgfn/emitir-mes`) gera as que faltam e só envia as já geradas e
  não enviadas (o worker, num pedido de emissão já `ok`, lê o PDF e envia sem abrir janela). Envio pelo canal das guias
  (`configurarModo`: teste = `ENVIO_NUMERO_ENSAIO`; `ENVIO_GUIAS_MODO=real` = "WhatsApp para envio" do cliente) e marca
  `enviada_cliente`/`enviada_em`/`enviada_modo` (teste | real | manual); caixinha editável no painel
  (`POST /pgfn/emissoes/:id/enviada`). Depois de Consultar, o robô lê a tabela inteira (`analisarPrestacoesPgfn`, shared/src/pgfn.ts) e grava
  `situacao` (com_pendencias | mes_pago | mes_a_pagar) e `pendencias` (prestações de meses anteriores sem ✓ e com saldo;
  pendência manda no status). Mês pago: não emite nem envia. Com pendências: emite e envia só a do mês, com o aviso
  das atrasadas na mensagem. Opção "Mês + pendentes" (`pendentes: true` → `pgfn_emissoes.incluir_pendentes`): na
  mesma janela, depois da do mês, volta à tabela (voltar do navegador) e emite cada parcela em atraso; cada guia vira uma
  emissão própria (mês dela), com PDF e envio.
  **Tela no servidor** (cada pessoa emite do próprio computador): serviço `Dockerfile.tela` (Chromium do Playwright 1.65.1
  em Xvfb + x11vnc com `TELA_SENHA` + noVNC na 6080 + `run-server` na 3000). Com `PGFN_TELA_WS`, o worker de produção
  consome a fila da PGFN e abre a janela lá (`headless: false` por `x-playwright-launch-options`); o painel mostra
  "Abrir tela do SISPAR" (`TelaSispar`, iframe do `PGFN_TELA_URL`) enquanto o pedido está `rodando`. PDFs em produção:
  `ARMAZENAMENTO=banco` (tabela `arquivos`), porque worker e API são containers diferentes. Nunca resolver captcha por serviço (2captcha etc.).
- **Certidão federal** (`src/cnd.ts`, Consulta CND do SERPRO; produto separado do Integra, OAuth com
  `CND_CONSUMER_KEY`/`SECRET`, sem certificado nem procuração; `CND_AMBIENTE=trial` = demonstração pública, CNPJs
  `00000000000001` a `...03`). Formato confirmado no trial (15/12/2026): status 1/2 emitida, 3 não emitida, 4 impeditiva,
  7 = repetir com a `Chave`, 5/6 = tentar de novo. Na sincronização do **cadastro** (1 consulta, cobrada; independe do
  regime) grava em `cnd_federais` com o PDF; ficha do cliente mostra situação, validade, "Baixar PDF" e "Consultar
  agora" (`POST /clientes/:cnpj/cnd`, cobrado; a api também lê `CND_*`). O worker renova sozinho, todo dia às 7h (fila
  `renova-cnd`), as certidões emitidas de clientes ativos que vencem em até 15 dias (`clientesCndARenovar`). `/certidoes` lista a
  certidão federal de cada cliente ativo (`GET /certidoes`) e a Visão geral (`/`, `GET /visao-geral`) resume clientes,
  CND, parcelamentos e notas dos últimos 12 meses (NF-e, NFC-e, CT-e e NFS-e do Zen; prestada = saída), tudo do banco (os dados de exemplo saíram).
- Tarefas (agenda do escritório, no estilo do Tareffa): `/tarefas` e `/tarefas/configurar`.
  Regras puras em `shared/src/tarefas.ts` (prazo = dia X, N meses após a competência,
  sem ajuste de feriado; trimestral nos meses 3/6/9/12; anual no mês configurado).
  `POST /tarefas/gerar` cria as tarefas da competência (idempotente) e aplica a baixa
  automática pelos dados do PGDAS-D (`simples_operacoes`). "Estou como" ainda fica no
  navegador e vai como `autor` (o login existe, mas não está ligado às tarefas). O web chama a API pelo repasse `/painel-api/[...caminho]`,
  que só aceita tarefas, equipe, servicos, atribuicoes, clientes e receita. Cliente inativo
  não recebe tarefas novas.
- Guia do parcelamento: o web chama os Route Handlers `/parcelamentos/[cnpj]/parcelas` e
  `/guia`, que repassam ao `apps/api` (POST, porque é cobrado). A API só chama o Integra se
  o banco tiver parcelamento ativo do cliente na modalidade; sem as variáveis `INTEGRA_*`,
  essas rotas respondem 503 e o resto da API funciona.

## Syncs do ingest

- `apps/ingest` (`sync:nfse`): grava cada lote do ADN e o cursor na mesma
  transação; pode rodar de novo à vontade (upsert, cursor nunca recua). Um XML
  que não se lê derruba o lote com o NSU na mensagem. Elementos `xsi:nil="true"`
  contam como ausentes (`lerXml`).
- `apps/ingest` (`sync:notas`): NF-e, NFC-e e CT-e do Q-Drive (Zen) para `documentos_fiscais` e
  NFS-e para `nfse_zen`,
  mês a mês. Sem `--cnpj`, usa os clientes ativos do cadastro; sem datas, do dia 1 do mês
  passado até hoje. Upsert que atualiza tudo (o Zen é a fonte das notas); nada é apagado.
  No painel: `/notas/nfe`, `/notas/nfce` e `/notas/cte` leem `GET /notas?modelo=&mes=`; `/notas/nfse`
  lê `GET /nfse?mes=` (prestadas/tomadas). Sempre um mês por
  vez, mês no endereço; sem mês, o mais recente com notas). Nome do cliente vem de `clientes`.
## Cadastro, automações, envio, login, certificados

- Cadastro de clientes (`/clientes`, `/clientes/novo`, `/clientes/[cnpj]/opcoes`): **o painel manda**.
  `/clientes/[cnpj]` é o **painel do cliente** (estilo escuro novo, só nesta tela por enquanto): situação por processo
  em que ele se enquadra (Simples, MEI, DCTFWeb, parcelamentos, CND, certificado; regras em `apps/web/lib/painel-cliente.ts`),
  próximos vencimentos, faturamento pelas notas e enquadramento. Lê endpoints que já existem, sem API própria.
  **Tema claro/escuro do site inteiro** (`apps/web/lib/tema.ts`, num `<style>` do layout): o modo escuro troca o valor
  das cores do `@theme` (papel, tinta, suave, linha...), `--color-superficie` substitui o `bg-white` dos cartões e
  `--color-titulo` o marinho dos títulos; o painel do cliente tem variáveis `--p-*`. Botão no topo de todas as páginas
  (`AlternarModo`) grava o cookie `modo` e o `data-modo` do `<html>` (script no `<head>` evita piscar); sem escolha,
  segue o sistema. Em cor nova, use os tokens (nunca `bg-white`/hex soltos).
  **Layout no fluxo da HubStrom (MonitorHub)**: cabeçalho fino no topo (`CabecalhoApp`: logo, claro/escuro, conta,
  configurações, Sair) e a navegação na barra lateral (`BarraLateral`); abas de topo só dentro de cada página, quando
  fizer sentido. O Dashboard (`/`) segue o MonitorHub: rosca dos clientes pela pior situação, barras por processo,
  próximas entregas (Todos/Atrasados/Entregues), clientes mais críticos e parcelamentos em risco (regras puras em
  `apps/web/lib/monitor.ts`; peças visuais em `components/monitor-ui.tsx`). Próximas telas: mesmo padrão (indicadores,
  ações, filtros, tabela de clientes com situação, lupa abrindo o histórico do cliente): `TabelaProcesso`
  (indicadores que filtram, busca, selo, lupa) e `AbasPagina` (abas de topo da página). Já no padrão: `/simples`
  (abas Clientes e Quadro do ano), `/mei` (separadas) e `/dctfweb`.
  O `sync:clientes` (`gravarCliente`) só preenche campos vazios (coalesce); `codigo`,
  `regime` e `grupos` são do Zen e sempre atualizados. O nome das empresas nas telas vem
  de `clientes`; o `sync:parcelamentos` busca no Zen os CNPJs que faltam.
- Cliente novo traz tudo do Zen sozinho: o `POST /clientes` grava uma linha em `sincronizacoes`
  (`na_fila`) e publica na fila `sync-cliente` (pg-boss, no mesmo Postgres; nome e formato em
  `shared/src/filas.ts`). O worker do ingest pega o pedido, traz cadastro (só vazios) e notas
  desde 1º/jan do ano anterior (`sincronizarCliente`) e marca `ok`/`falhou`. Na sincronização do **cadastro** (não no botão) o worker também consulta, pelo
  Integra (cobrado), em **cascata que para no primeiro grupo** (`sincronizarIntegraCliente` em `integra-cliente.ts`):
  presumido/real/outro não consulta nada; Simples ou em branco consulta o PGDAS-D (ano atual e anterior, cobrindo 12 meses) e, se achar declaração, só os 4
  parcelamentos do Simples (o MEI fica `pulado`); senão (ou regime MEI) consulta a dívida ativa do MEI (5 anos) e os 4
  parcelamentos do MEI; se não for nenhum dos dois, `fora` (passa direto). Erro temporário interrompe a cascata.
  Risco aceito: ex-MEI que virou Simples não tem os parcelamentos antigos do MEI consultados. A API só publica:
  não tem o token. Fila com política `short` (um pedido esperando por CNPJ). Na ficha,
  `/clientes/[cnpj]` mostra o status e o botão "Sincronizar" (`POST /clientes/:cnpj/sincronizar`, origem `botao`:
  **completa**, Zen + Receita, como no cadastro). Ao abrir o cliente, pede sozinha (se a última tem mais de 6 h) com
  `{ automatica: true }` → origem `abertura`, também **completa** (Zen + Receita, cobrada).
- **Notas diárias**: o worker (`notas-diarias`, 1h) traz do Zen as notas de todos os clientes ativos, do dia 1 do mês
  passado até hoje (`sincronizarNotas`).
- **Sincronização do mês**: no dia `ENVIO_GUIAS_DIA` (o mesmo do envio das guias), às 2h (Recife), o worker
  (`agenda-sync-mensal`) põe na fila a sincronização **só do mês anterior** de cada cliente ativo (origem `agenda`: notas do mês, PGDAS-D do
  ano dele, 1 mês de DCTFWeb (o mês do DAS-MEI sai da emissão do envio, uma só), pagamentos desde o dia 1 do mês; sem a CND, que renova sozinha); pula quem já tem uma aberta. O envio das guias (6h) só começa quando não há sincronização aberta
  (senão tenta de novo a cada 10 min).
- **Guias de apuração do mês** (`apps/ingest/src/envio-guias-mes.ts`): no mesmo dia do envio das parcelas, fila
  `envio-guia-mes` emite e manda (mesmo canal e ensaio) o DAS do Simples (mês declarado, não pago, com valor), o DAS-MEI
  (regime MEI) e a guia da DCTFWeb (tem funcionários, não paga) da competência anterior; guia do mesmo tipo e mês já na
  tabela `guias` (inclusive gerada no botão do painel) não é reemitida. FGTS e PGFN ficam de fora.
- Envio mensal da guia de parcelamento (Simples/MEI) pelo WhatsApp: o worker agenda
  `agenda-envio-guias` todo dia às 8h (Recife); no dia `ENVIO_GUIAS_DIA` (1 a 28; sem ela ou inválida, 10)
  ou no próximo dia útil (`diaEnvioGuias`, `lerDiaEnvioGuias`) enfileira um `envio-guia` por parcelamento ativo de cliente ativo. Cada um
  lista as parcelas no Integra (as de meses anteriores = em atraso), emite a guia do mês e manda
  PDF + mensagem (`mensagemGuia`, modelos aprovados em `shared/src/envio-guia.ts`) pela
  API do Digisac (`apps/ingest/src/digisac.ts`), com pausa de 20–60 s. Registro em
  `envios_guia` (único por cliente + modalidade + mês + ensaio). **Padrão é ensaio**: sem
  `ENVIO_GUIAS_MODO=real`, tudo vai para `ENVIO_NUMERO_ENSAIO`. Contato do cliente: campo
  "WhatsApp para envio" do cadastro. Variáveis: `DIGISAC_URL`, `DIGISAC_TOKEN`,
  `DIGISAC_SERVICE_ID` (token nunca em log), além das `INTEGRA_*`.
- **Login**: tabelas `usuarios` (senha só como hash scrypt, `apps/api/src/services/senha.ts`) e
  `sessoes` (só o SHA-256 do token; 12 h). A API exige `Authorization: Bearer` em toda rota menos
  `/saude` e `/auth/entrar` (`criarServidor({ sessao })`; os testes montam sem). O web guarda o
  token no cookie httpOnly `bmn_sessao` (`/login`, `/login/entrar`, `/sair`), repassa em
  `buscarApi`/`repassarApi` e volta para `/login` no 401; `proxy.ts` só faz a checagem otimista.
  Páginas que capturam erro da API chamam `unstable_rethrow` para o redirecionamento passar.
  Usuários: `pnpm --filter @zen/api usuario:criar|usuario:senha|usuario:desativar|usuario:admin|usuario:comum` (senha pedida
  na hora, nunca em argumento). `usuarios.admin` libera a engrenagem ao lado do "Sair" (`/configuracoes`,
  com o certificado do escritório e os **usuários**); certificado sem cliente (do escritório) só admin envia (403).
  Usuários pelo painel (`/usuarios`, só admin; `routes/usuarios.ts`): criar com senha inicial (mesmas regras do
  login), papel admin ou colaborador (`usuarios.admin`), desativar/reativar e redefinir senha. Desativar, trocar a
  senha ou o papel apaga as sessões da pessoa. Ninguém tira o próprio admin nem se desativa, e o painel nunca fica
  sem admin ativo. Redefinir a senha de **outra** pessoa exige a senha do admin (`senhaAdmin`, conferida na API);
  a própria senha se troca em **Minha conta** (`/conta`, ícone ao lado do "Sair" para todos; `POST /auth/senha` pede a
  senha atual, conta erros no limite do login e derruba as outras sessões, mantendo a atual).
  Senha nunca vai para código, log ou repositório.
- **Certificados digitais** (`/certificados`): upload do A1 (.pfx + senha) no painel. A API abre o
  certificado para conferir a senha e ler titular/validade/impressão digital, e guarda `.pfx` e senha
  **só cifrados** pelo KMS do Infisical (`apps/api/src/services/cofre.ts`; self-hosted no Easypanel, banco
  `infisical` próprio no mesmo Postgres). Variáveis `INFISICAL_URL`, `INFISICAL_CLIENT_ID`,
  `INFISICAL_CLIENT_SECRET`, `INFISICAL_KMS_KEY_ID`; sem elas o upload responde 503. Novo do mesmo dono
  marca o anterior como `substituido` e grava a validade em `clientes`. O **Integra** (api e worker) usa o e-CNPJ do escritório
  guardado aqui (`criarIntegraComFonte` + `fonteCertificadoDoBanco`): a cada chamada confere o id do certificado ativo
  e só reabre quando muda (troca em Configurações vale sem reiniciar); sem certificado no banco, usa
  `INTEGRA_CERTIFICADO_PFX(_BASE64)`. O `Cofre` (Infisical) fica no dfe-client; worker também precisa das `INFISICAL_*`.
  A SEFAZ/ADN (probe, sync:nfse) e os CLIs sync:simples/parcelamentos ainda leem o certificado do ambiente. Também dá para enviar no
  cadastro de cliente novo (opcional, enviado logo depois de criar) e na ficha do cliente (`GET /certificados?cliente=`).
- `GET /receita/cnpj/:cnpj` preenche o formulário e **não grava**. A fonte fica atrás de
  `FonteCnpj` (`apps/api/src/services/receita-cnpj.ts`): hoje BrasilAPI com a Minha Receita (mesma base e formato) de reserva, porque a BrasilAPI
  responde 403 ao IP da VPS (`fonteComReserva`); dados abertos da Receita; a Consulta CNPJ do SERPRO entra como outra implementação. O regime é
  só sugestão (`sugerirRegime` em `shared/src/clientes.ts`); quem confirma é o usuário.
