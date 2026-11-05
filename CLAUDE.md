# zen-dashboard

Monorepo TypeScript (pnpm workspaces) para a BMN Contabilidade. Integra a API REST
do Questor Zen (CNDs, notas fiscais, eDoc) e expõe os dados num dashboard e num
servidor MCP para o Claude.

Ambiente: Windows, terminal PowerShell, pnpm 12.

## Estrutura

Arquitetura planejada. Só o `apps/web` existe por enquanto; não crie os outros
apps/packages sem pedido explícito.

| Workspace              | Papel |
| ---------------------- | ----- |
| `apps/ingest`          | Sync agendado com pg-boss + rota de webhook do eDoc. **Único** lugar que conhece o token do Zen. |
| `apps/api`             | Fastify: REST (`src/routes`), regras de negócio (`src/services`) e servidor MCP (`src/mcp`). Não tem o token do Zen. |
| `apps/web`             | Next.js (App Router), só frontend. Busca dados no `apps/api` via Server Components. |
| `packages/zen-client`  | Chamadas à API do Zen + normalização com zod. |
| `packages/db`          | Schema e migrations com Drizzle (Postgres). |
| `packages/shared`      | Tipos e utilitários puros, sem código de servidor. |

## Regras de import

- `web` → `shared`
- `api` → `db`, `shared`
- `ingest` → `zen-client`, `db`, `shared`
- `zen-client` → `shared`
- Packages nunca importam apps; apps nunca importam outros apps.

## Convenções

- Pacotes internos usam o escopo `@zen/` (ex.: `@zen/web`) e são referenciados
  com `"workspace:*"`.
- Segredos: o token do Zen fica só no `apps/ingest`. Nenhum segredo em variável
  `NEXT_PUBLIC_`.
- Existe um único `pnpm-lock.yaml`, na raiz. Não crie lockfiles nem
  `pnpm-workspace.yaml` dentro de apps/packages, e não edite o lockfile à mão.
- Configurações do pnpm (`allowBuilds`, `catalog` etc.) ficam no
  `pnpm-workspace.yaml` da raiz.
- Não altere o `tsconfig.json` gerado pelo Next em `apps/web`.

## Comandos

```powershell
pnpm install                      # sempre na raiz
pnpm --filter @zen/web dev
pnpm --filter @zen/web build
```
