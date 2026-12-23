# zen-dashboard

Monorepo TypeScript (pnpm workspaces) para a BMN Contabilidade. Painel do escritório com
as notas (hoje do Questor Zen), Simples, MEI, DCTFWeb, FGTS, parcelamentos, certidões e
tarefas, usando as APIs oficiais (Integra Contador, SEFAZ, ADN) e robôs onde não há API.
O objetivo é trocar o Zen pelas fontes oficiais; pesquisa em `docs/apis-oficiais.md`.

Ambiente: Windows, terminal PowerShell, pnpm 12, Node 24.

## Estrutura

Existem `apps/web`, `apps/api`, `apps/ingest`, `packages/shared`, `packages/zen-client`, `packages/dfe-client`
e `packages/db`.
Não crie os outros apps/packages sem pedido explícito.

| Workspace              | Papel |
| ---------------------- | ----- |
| `apps/ingest`          | Syncs (`sync:*`) e o **worker** da fila pg-boss (`src/worker.ts`, sobe no `pnpm dev`). **Único** lugar que conhece o token do Zen. |
| `apps/api`             | Fastify: REST (`src/routes`), e regras de negócio (`src/services`). Não tem o token do Zen. Lê do banco; chamadas externas, na hora: Integra Contador (guias, PDFs e simulação do PGDAS-D) e consulta pública de CNPJ (BrasilAPI) para o cadastro. |
| `apps/web`             | Next.js (App Router), só frontend. Busca dados no `apps/api` via Server Components. |
| `packages/zen-client`  | Chamadas à API do Zen + normalização com zod. |
| `packages/dfe-client`  | APIs oficiais com mTLS: distribuição de NF-e e CT-e (SOAP, SEFAZ), NFS-e (REST, ADN), parcelamentos do Simples/MEI e PGDAS-D (Integra Contador, SERPRO). |
| `packages/db`          | Schema e migrations com Drizzle (Postgres). |
| `packages/shared`      | Tipos e utilitários puros, sem código de servidor (`types: []`). |

## Regras de import

- `web` → `shared` (o contrato JSON da API fica em `shared/src/contratos.ts`)
- `api` → `db`, `dfe-client` (só Integra Contador e Consulta CND), `shared`
- `ingest` → `zen-client`, `dfe-client`, `db`, `shared`
- `zen-client` → `shared`
- `dfe-client` → `shared`
- Packages nunca importam apps; apps nunca importam outros apps.

## Convenções

- Pacotes internos usam o escopo `@zen/` (ex.: `@zen/web`) e são referenciados
  com `"workspace:*"`. O `exports` aponta para o fonte `.ts` (sem build).
- Imports relativos com extensão `.ts` (`allowImportingTsExtensions` + `noEmit`);
  `import type` para tipos (`verbatimModuleSyntax`). Configuração comum em
  `tsconfig.base.json`; cada pacote tem `test/tsconfig.json` próprio.
- Nomes de pastas e arquivos em minúsculas (o deploy é Linux, que diferencia).
- Segredos: o token do Zen fica só no `.env` da raiz e no `apps/ingest`. Ele vai
  no caminho da URL e nunca pode aparecer em log ou mensagem de erro (`ZenError`
  guarda só o endpoint). Nenhum segredo em variável `NEXT_PUBLIC_`.
- Certificados digitais (`.pfx`) ficam fora do repositório (`*.pfx`/`*.p12` no
  `.gitignore`); caminho e senha em `CERTIFICADO_PFX`/`CERTIFICADO_SENHA` no `.env`. O do
  Integra pode vir como arquivo (`INTEGRA_CERTIFICADO_PFX`) ou em base64
  (`INTEGRA_CERTIFICADO_PFX_BASE64`, usado no servidor; `lerCertificadoIntegra`).
- Deploy: `Dockerfile` (API; `SERVICO=worker` para o worker) e `Dockerfile.web` (painel), no
  Easypanel. Só o web é exposto; a API escuta em `API_HOST` (0.0.0.0 no container). Scripts
  usam `--env-file-if-exists` (no servidor as variáveis vêm do Easypanel).
  Senha e certificado nunca vão para log ou mensagem de erro.
- Existe um único `pnpm-lock.yaml`, na raiz. Não crie lockfiles nem
  `pnpm-workspace.yaml` dentro de apps/packages, e não edite o lockfile à mão.
- Configurações do pnpm (`allowBuilds`, `catalog` etc.) ficam no
  `pnpm-workspace.yaml` da raiz. Versões de dependências comuns vêm do `catalog:`.
- TypeScript está no 5.x pelo catálogo. Antes de trocar a versão principal,
  confira as peer dependencies do `apps/web` (Next, typescript-eslint).
- Não altere o `tsconfig.json` gerado pelo Next em `apps/web`. Única exceção:
  `allowImportingTsExtensions: true`, necessário para o web importar o
  `@zen/shared` (que usa imports `.ts`); funciona porque o Next já usa `noEmit`.
- Formatação e lint com Biome (`biome.json` na raiz; o lint ignora `apps/web`).
  Finais de linha LF (`.gitattributes`).
- Commits no padrão Conventional Commits, em português.

## Dados de clientes

- Testes usam dados fictícios ou de demonstração da collection do Zen; nunca
  dados reais de clientes.
- `probe-output/` (respostas cruas do probe) está no `.gitignore`: nunca
  versionar nem colar o conteúdo em conversas. O resumo do console do probe é
  feito para não conter dados de clientes e pode ser compartilhado.

## zen-client

- `src/client.ts`: HTTP com token em closure, timeout, novas tentativas com
  backoff (só erros temporários) e intervalo mínimo entre requisições.
- `src/zen.ts`: `createZen(config)` com as buscas (`buscarCliente`,
  `listarCategorias`, `buscarCertidoes`, `buscarNfe`, `buscarNfce`, `buscarCte`, `buscarNfse`).
- `src/schemas/`: um subdiretório por módulo do Zen (`cnd`, `crm`, `edoc`,
  `qdrive`) e `conversores.ts`, comum a todos. Schemas são estritos de propósito:
  um formato inesperado deve falhar, não passar em silêncio.
- `scripts/probe.ts`: consulta o Zen real e confere os schemas. Só chama as
  consultas de `CONSULTAS_PERMITIDAS` (método + rota); nunca acrescente rotas
  que gravem (`importar*`, `atualizar*`, `cadastrar`, `nfse` POST, PUT). Método
  não garante leitura: `GET cancelardocumento/{id}` cancela um documento do eDoc.

Comportamento real da API, confirmado pelo probe (a documentação e os exemplos
da collection em `docs/` erram em vários pontos):

- CND (`pegarcertidoesmesanocnpj`): `Cnpj` é lista de **texto**; em número o Zen
  responde 400. `Cnpj: []` traz todos os clientes. `Month`/`Year` filtram pela
  **emissão**. `Situation` "1" = negativa (nada consta), "0" = positiva; quem diz
  se o cliente está em dia é `Status`. Em certidões `Manual` as datas são
  digitadas e podem divergir do documento.
- Q-Drive: corpo dentro de `{ search }` (exceto NFS-e), `"Json": true`
  obrigatório, paginação `Take`/`Skip`. O `Type` da requisição filtra pelo lado
  do cliente (0 entrada, 1 saída, 2 ambos); o `Type` da resposta é o lado do
  emitente, por isso o schema usa `MovementType`. Série e número saem da chave
  de acesso. `File` vem `null` em nota cancelada sem evento.
- NFS-e (`POST nfse/filter`, probe de 01/12/2026): corpo **sem** `{ search }`, datas da
  requisição em dd/mm/aaaa e da resposta em ISO. O `Type` da resposta é do lado do
  **cliente consultado** (1 prestou, 0 tomou), ao contrário da NF-e: por isso a consulta é
  um cliente por vez. Sem chave de acesso (registro = `Id` do Zen); `LiquidValue` em float.
- Booleanos chegam como "True"/"False"; valores como "1.234,56"; datas de
  resposta do Q-Drive em ISO e da CND em dd/mm/aaaa; campos vazios como `null`.
- Erros de digitação nos nomes são do Zen e devem ser mantidos (`CnjpClient`,
  `CnjpIssuer`, `Logadouro`).

## dfe-client

Regras das APIs oficiais (detalhes e fontes em `docs/apis-oficiais.md`):

- Tudo exige certificado ICP-Brasil (mTLS). SEFAZ: o certificado precisa ter o
  mesmo CNPJ base do consultado. ADN: mesma raiz ou procuração.
- `src/sefaz.ts`: NFeDistribuicaoDFe e CTeDistribuicaoDFe. `sincronizarSefaz`
  segue o `ultNSU` de cada resposta; ao chegar em `maxNSU` ou receber 137,
  espera 1 hora. Pular a sequência ou consultar antes dá 656 (bloqueio de 1 h).
  Só existem os últimos 90 dias, e o NSU não é gerado de forma retroativa.
- Grave o lote e o `ultNSU` na mesma transação (`aoReceberLote`). Um único
  cursor por CNPJ: dois sistemas consultando o mesmo CNPJ geram 656.
- `src/nfse.ts`: `GET /contribuintes/DFe/{NSU}?lote=true&cnpjConsulta=`. O
  schema é mais solto até o probe confirmar o formato real.
- NFC-e e CND não têm API oficial de distribuição.
- `src/integra.ts`: Integra Contador (SERPRO). Certificado e contrato são do **escritório**
  (e-CNPJ da BMN); cada cliente dá procuração no e-CAC. Consulta respondida é **cobrada**:
  as rotas da API só chamam o Integra depois de conferir no banco (cliente, mês, parcelamento).
  O trial (`--trial`/`CND_AMBIENTE=trial`) só responde para CNPJs de demonstração.
- **O PGDAS-D nunca transmite declaração**: o cálculo usa `ClienteIntegra.simular`, que recusa
  pedido sem `indicadorTransmissao: false`. A única transmissão é a da DCTFWeb (só admin, CNPJ
  digitado como confirmação, `ClienteIntegra.transmitirDctfweb`, sem nova tentativa).
- Recusa da Receita sai como **422**, não 502 (`responderErroIntegra`).
- FGTS Digital e PGFN não têm API: robôs Playwright no worker. **Nunca** contornar ou resolver
  captcha por serviço; captcha = a pessoa resolve pela tela do servidor (PGFN; FGTS com `PGFN_TELA_WS`, espera 15 min) ou
  `LOGIN BLOQUEADO` (FGTS headless, sem a tela).
- Envio de guias pelo WhatsApp (Digisac): **padrão é ensaio** (tudo para `ENVIO_NUMERO_ENSAIO`);
  só `ENVIO_GUIAS_MODO=real` manda aos clientes.
- Painel: cor nova usa os tokens do tema (`apps/web/lib/tema.ts`), nunca `bg-white`/hex soltos.
  Telas novas seguem o padrão MonitorHub (`TabelaProcesso`, `AbasPagina`, `components/monitor-ui.tsx`).
- Detalhe de cada processo (Simples, MEI, guias, DCTFWeb, FGTS, PGFN, CND, tarefas, cadastro,
  automações do worker, login, certificados): **`docs/funcionalidades.md`**
  (`graphify section "<título>"` acha o trecho).
- O ADN guarda histórico (notas de 2023 vieram), ao contrário dos 90 dias da SEFAZ.
- O probe roda por padrão em homologação/produção restrita. Em produção, anote o
  `ultNSU` impresso e continue dele.

## db

- Postgres 18 de desenvolvimento via `compose.yaml`, na porta **5433** (só em 127.0.0.1;
  a 5432 fica livre para outros projetos).
  `POSTGRES_PASSWORD` e `DATABASE_URL` ficam no `.env` da raiz; use `127.0.0.1`
  na URL, não `localhost` (no Windows pode resolver para IPv6).
- `src/schema.ts`: tabelas `clientes`, `certidoes`, `documentos_fiscais`
  (NF-e, NFC-e e CT-e juntas, chave primária `cliente` + `chave`), `nfse` (chave
  primária `cliente` + `chave`, com o XML original), `nfse_eventos` (da nota, não do
  cliente; `nfse.cancelada` é recalculada a partir deles) e `cursores_distribuicao`
  (último NSU por fonte e documento consultado), `guias` (toda guia emitida), `dividas_mei`, `dctfweb_meses` e `parcelamentos` (chave primária
  `cliente` + `sistema` + `numero`, detalhe em jsonb), `simples_operacoes` (declarações
  e DAS do PGDAS-D, chave `cliente` + `declaracao` + `numero`) e `simples_consultas`
  (anos já consultados por cliente), `colaboradores`, `servicos` (catálogo, código único),
  `cliente_servicos` (atribuição + responsável) e `tarefas` (única por cliente + serviço +
  competência; checklist em jsonb), `envios_guia` (envio mensal da guia de parcelamento),
  `usuarios`/`sessoes` (login), `sincronizacoes` (pedidos de sync de cliente com o Zen),
  `nfse_zen` (NFS-e do Zen, chave `cliente` + `zen_id`; as
  tabelas `nfse`/`nfse_eventos` são do ADN, parado e sem dados). camelCase no
  TypeScript, snake_case no banco (`casing: "snake_case"`).
- O `db` não importa o `zen-client`; a conversão dos tipos do Zen para linhas
  do banco é papel do `apps/ingest`.
- Mudou o schema? `db:generate` cria uma migration nova em `migrations/`
  (versionada, não editar à mão) e `db:migrate` aplica. Nunca altere uma
  migration já aplicada.
- O `esbuild` (vem com o drizzle-kit) tem o script de instalação negado em
  `allowBuilds`: o binário chega pelo pacote opcional da plataforma.

## Comandos

```powershell
pnpm install                                   # sempre na raiz
pnpm dev                                       # Postgres + migrations pendentes + api, web e worker
pnpm build                                     # Postgres + migrations pendentes + build do web
pnpm migrate                                   # só aplica as migrations pendentes
pnpm -r typecheck                              # todos os pacotes
pnpm -r test                                   # node:test
pnpm check                                     # Biome (format + lint + imports)
pnpm --filter @zen/api dev                     # API em 127.0.0.1:3333 (precisa do Postgres)
pnpm --filter @zen/api usuario:criar --email <email> --nome "<nome>"  # usuário do painel (pede a senha)
pnpm --filter @zen/web dev
pnpm --filter @zen/web build
pnpm --filter @zen/zen-client probe --cnpj <CNPJ> --inicio AAAA-MM-DD --fim AAAA-MM-DD
docker compose up -d --wait                    # sobe o Postgres (Docker Desktop aberto)
pnpm --filter @zen/db db:generate --name <nome>  # migration a partir do schema
pnpm --filter @zen/db db:migrate               # aplica as migrations pendentes
pnpm --filter @zen/db db:studio                # navegador de tabelas do Drizzle
pnpm --filter @zen/ingest sync:nfse --cnpj <CNPJ> [--cnpj <outro>]  # ADN → banco
pnpm --filter @zen/ingest sync:parcelamentos --cnpj <CNPJ> [--sistema PARCSN] # Integra → banco
pnpm --filter @zen/ingest sync:parcelamentos --trial   # demonstração do SERPRO, sem contrato
pnpm --filter @zen/ingest worker                # só o worker das filas (cliente novo → Zen; guias dia 10)
pnpm --filter @zen/ingest envio:guias [--cnpj <CNPJ>] [--mes AAAA-MM]  # manda as guias do mês agora
pnpm --filter @zen/ingest fgts:guias --cnpj <CNPJ> --competencia MM/AAAA  # emite as GFD do FGTS Digital (Playwright)
pnpm --filter @zen/ingest sync:clientes --cnpj <CNPJ>   # Zen → clientes (só preenche campos vazios)
pnpm --filter @zen/ingest sync:notas [--cnpj <CNPJ>] [--inicio AAAA-MM-DD] [--fim ...] [--modelo nfe|nfce|cte|nfse]  # Q-Drive → banco
pnpm --filter @zen/ingest sync:simples --cnpj <CNPJ> [--ano 2026]  # PGDAS-D → banco (1 consulta/ano)
pnpm --filter @zen/ingest sync:simples --trial   # demonstração do SERPRO (ano 2018)
pnpm --filter @zen/dfe-client probe --servico nfe|cte|nfse --cnpj <CNPJ> [--uf PE] [--ambiente ...] [--nsu N]
```

No `probe`, não use `--` antes dos argumentos (o pnpm repassa o `--` literal).

## graphify

This project has a knowledge graph at graphify-out/ with god nodes, community structure, and cross-file relationships.

Rules:
- When graphify-out/graph.json exists, run `graphify query "<question>"` before your first grep, search or source-file read for a codebase question, and put this rule in every subagent prompt that explores code. Read raw files only for lines the graph or an earlier read already located. Use `graphify path "<A>" "<B>"` for relationships and `graphify explain "<concept>"` for focused concepts. When the answer is under a Markdown heading, `graphify section "<heading>"` prints that section's text, so the .md need not be opened. These return a scoped subgraph, usually much smaller than GRAPH_REPORT.md or raw grep output.
- If graphify-out/wiki/index.md exists, use it for broad navigation instead of raw source browsing.
- Read graphify-out/GRAPH_REPORT.md only for broad architecture review or when query/path/explain do not surface enough context.
- After modifying code, run `graphify update .` to keep the graph current (AST-only, no API cost).
- A committed graphify-out/graph.json is rewritten whole on every build, so a large diff to it in a pull request is expected. Do not flag it as churn or suggest skipping the graph rebuild or its hooks.
