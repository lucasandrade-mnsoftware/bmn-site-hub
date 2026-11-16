# zen-dashboard

Monorepo TypeScript (pnpm workspaces) para a BMN Contabilidade. Integra a API REST
do Questor Zen (CNDs, notas fiscais, eDoc) e expõe os dados num dashboard e num
servidor MCP para o Claude.

Ambiente: Windows, terminal PowerShell, pnpm 12, Node 24.

## Estrutura

Existem `apps/web`, `packages/shared`, `packages/zen-client` e `packages/db`.
Não crie os outros apps/packages sem pedido explícito.

| Workspace              | Papel |
| ---------------------- | ----- |
| `apps/ingest`          | Sync agendado com pg-boss + rota de webhook do eDoc. **Único** lugar que conhece o token do Zen. |
| `apps/api`             | Fastify: REST (`src/routes`), regras de negócio (`src/services`) e servidor MCP (`src/mcp`). Não tem o token do Zen. |
| `apps/web`             | Next.js (App Router), só frontend. Busca dados no `apps/api` via Server Components. |
| `packages/zen-client`  | Chamadas à API do Zen + normalização com zod. |
| `packages/db`          | Schema e migrations com Drizzle (Postgres). |
| `packages/shared`      | Tipos e utilitários puros, sem código de servidor (`types: []`). |

## Regras de import

- `web` → `shared`
- `api` → `db`, `shared`
- `ingest` → `zen-client`, `db`, `shared`
- `zen-client` → `shared`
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
  `listarCategorias`, `buscarCertidoes`, `buscarNfe`, `buscarNfce`, `buscarCte`).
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
- Booleanos chegam como "True"/"False"; valores como "1.234,56"; datas de
  resposta do Q-Drive em ISO e da CND em dd/mm/aaaa; campos vazios como `null`.
- Erros de digitação nos nomes são do Zen e devem ser mantidos (`CnjpClient`,
  `CnjpIssuer`, `Logadouro`).

## db

- Postgres 18 de desenvolvimento via `compose.yaml` (porta só em 127.0.0.1).
  `POSTGRES_PASSWORD` e `DATABASE_URL` ficam no `.env` da raiz; use `127.0.0.1`
  na URL, não `localhost` (no Windows pode resolver para IPv6).
- `src/schema.ts`: tabelas `clientes`, `certidoes` e `documentos_fiscais`
  (NF-e, NFC-e e CT-e juntas, chave primária `cliente` + `chave`). camelCase no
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
pnpm -r typecheck                              # todos os pacotes
pnpm -r test                                   # node:test
pnpm check                                     # Biome (format + lint + imports)
pnpm --filter @zen/web dev
pnpm --filter @zen/web build
pnpm --filter @zen/zen-client probe --cnpj <CNPJ> --inicio AAAA-MM-DD --fim AAAA-MM-DD
docker compose up -d --wait                    # sobe o Postgres (Docker Desktop aberto)
pnpm --filter @zen/db db:generate --name <nome>  # migration a partir do schema
pnpm --filter @zen/db db:migrate               # aplica as migrations pendentes
pnpm --filter @zen/db db:studio                # navegador de tabelas do Drizzle
```

No `probe`, não use `--` antes dos argumentos (o pnpm repassa o `--` literal).
