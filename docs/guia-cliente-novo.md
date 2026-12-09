# Guia de implementação: cliente novo traz tudo do Zen sozinho

> **Situação (09/12/2026): implementado.** Este guia ficou como registro de como foi feito.
> Arquivos reais: `packages/shared/src/filas.ts`, tabela `sincronizacoes` (migration 0007),
> `apps/ingest/src/{notas-sync,sincronizar-cliente,worker}.ts`,
> `apps/api/src/services/{fila,sincronizacoes}.ts`, rotas em `apps/api/src/routes/clientes.ts`
> e o cartão `apps/web/components/cartao-sincronizacao.tsx`. Diferenças do plano: na v12 o
> import é `import { PgBoss } from "pg-boss"`; a fila usa a política `short` (um pedido esperando
> por CNPJ); o pedido leva o `sincronizacaoId` da linha criada pela API.

**Objetivo:** ao cadastrar um cliente no painel (`/clientes/novo`), o sistema busca no Zen,
sem ninguém rodar comando, o cadastro dele e as notas (NF-e, NFC-e, CT-e e NFS-e) do
período, e mostra na ficha do cliente que a sincronização terminou.

Este guia é o roteiro para **implementar** isso: onde mexer, em que ordem, e esqueletos de
código para completar. A visão geral do projeto está em [`guia-projeto.md`](guia-projeto.md).

---

## 1. O problema de arquitetura (leia antes de codar)

O cadastro é gravado pela **API** (`POST /clientes`). Mas a API **não pode ter o token do
Zen**: a regra do projeto é que só o `apps/ingest` conhece o token (ver `CLAUDE.md`).
Então a API não pode simplesmente chamar o Zen depois de salvar.

A solução é uma **fila**:

```
 Painel (web)                API                     Postgres                 Ingest (worker)
 "Cadastrar cliente" ──▶ POST /clientes ──▶ grava cliente
                                           └──▶ fila: "sync-cliente" {cnpj}
                                                              │
                                                              ▼
                                                    worker pega o pedido ──▶ Zen
                                                    grava cadastro + notas
                                                    grava o resultado em
                                                    "sincronizacoes"
 Ficha do cliente  ◀── GET /clientes/:cnpj/sincronizacao ◀── lê o resultado
```

- A API só **deixa um pedido** na fila (sem token, sem chamar o Zen).
- O **worker** (um processo do `apps/ingest` que fica rodando) pega o pedido e faz o
  trabalho, com o token.
- O resultado fica numa tabela que a tela consulta.

**Ferramenta da fila: pg-boss.** É uma fila que usa o próprio Postgres (cria um schema
`pgboss` separado; não mexe nas nossas tabelas). Já estava no plano do `CLAUDE.md` para o
ingest. Vantagens: não precisa de Redis, tem nova tentativa automática, evita pedido
duplicado e permite agendar a rotina mensal depois.

---

## 2. Ordem de implementação

| # | O quê | Onde |
|---|---|---|
| 1 | Instalar o pg-boss | `pnpm-workspace.yaml` (catálogo), `apps/ingest`, `apps/api` |
| 2 | Nome da fila e formato do pedido | `packages/shared/src/filas.ts` |
| 3 | Tabela do resultado | `packages/db/src/schema.ts` + migration |
| 4 | Extrair a lógica do `sync:notas` para uma função | `apps/ingest/src/notas-sync.ts` |
| 5 | Worker que consome a fila | `apps/ingest/src/worker.ts` + script + `pnpm dev` |
| 6 | API publica o pedido ao criar o cliente | `apps/api/src/routes/clientes.ts`, `index.ts`, `servidor.ts` |
| 7 | Rota de status e botão "Sincronizar com o Zen" | API + `apps/web` |
| 8 | Testes | cada pacote |
| 9 | (Depois) rotina mensal agendada | worker |

Faça e teste um passo de cada vez. Os passos 2 a 4 não mudam nada visível; dá para
commitar no meio.

---

## 3. Passo a passo

### Passo 1: instalar o pg-boss

1. Veja a versão atual em <https://github.com/timgit/pg-boss>. Os esqueletos deste guia
   foram escritos pensando na v10; o projeto instalou a **v12**, então confira o `README`
   e os tipos (`node_modules/pg-boss/dist/index.d.ts`): export, `work` e `send` mudaram.
2. Ponha no catálogo da raiz (`pnpm-workspace.yaml`, seção `catalog:`):

   ```yaml
   pg-boss: ^10.0.0   # troque pela versão que você conferiu
   ```

3. Instale nos dois apps, sempre da raiz:

   ```powershell
   pnpm --filter @zen/ingest add "pg-boss@catalog:"
   pnpm --filter @zen/api add "pg-boss@catalog:"
   ```

### Passo 2: o contrato da fila (`packages/shared/src/filas.ts`)

API e worker precisam combinar o **nome** da fila e o **formato** da mensagem. Como os dois
importam `shared`, é o lugar certo (é só tipo e constante, nada de servidor).

```ts
/** Fila: sincronizar um cliente com o Zen (cadastro + notas). */
export const FILA_SYNC_CLIENTE = "sync-cliente";

export type PedidoSyncCliente = {
  /** CNPJ/CPF sem máscara. */
  cnpj: string;
  /** AAAA-MM-DD: de quando buscar as notas. */
  desde: string;
  /** Quem pediu: "cadastro" (automático) ou "botao" (manual na ficha). */
  origem: "cadastro" | "botao";
};
```

Exporte no `packages/shared/src/index.ts`.

**Decisão a tomar:** qual `desde` usar para cliente novo. Sugestão: 1º de janeiro do ano
anterior (dá o ano corrente inteiro + o anterior para comparar com o PGDAS-D). O Zen guarda
histórico; período maior = sync mais demorado.

### Passo 3: tabela do resultado (`packages/db/src/schema.ts`)

Para a tela mostrar "sincronizando… / terminou com 42 notas / falhou", grave o resultado
numa tabela nossa (mais simples de ler do que as tabelas internas do pg-boss).

```ts
export const statusSync = pgEnum("status_sync", ["na_fila", "rodando", "ok", "falhou"]);

/** Uma sincronização de cliente com o Zen (pedida no cadastro ou pelo botão). */
export const sincronizacoes = pgTable("sincronizacoes", {
  id: serial().primaryKey(),
  cliente: documento().notNull(),
  origem: text().notNull(),
  status: statusSync().notNull().default("na_fila"),
  pedidoEm: timestamp({ withTimezone: true }).notNull().defaultNow(),
  iniciadoEm: timestamp({ withTimezone: true }),
  terminadoEm: timestamp({ withTimezone: true }),
  /** Só contagens, ex.: { nfe: 12, nfse: 30, cadastro: true }. Nada de dado de cliente. */
  resumo: jsonb(),
  /** Mensagem de erro já mascarada (sem token, CNPJ mascarado). */
  erro: text(),
}, (t) => [index("sincronizacoes_cliente_idx").on(t.cliente, t.pedidoEm)]);
```

Depois: `pnpm --filter @zen/db db:generate --name sincronizacoes`.

### Passo 4: extrair a lógica do `sync:notas`

Hoje a lógica está dentro do script `apps/ingest/src/sync-notas.ts`, misturada com leitura
de argumentos e `process.exit`. O worker precisa chamar a **mesma** lógica. Separe:

- **`apps/ingest/src/notas-sync.ts`** (novo): uma função pura de efeito, sem
  `console`/`process`:

  ```ts
  export type ResultadoNotas = Record<ModeloSync, number> & { falhas: string[] };

  export async function sincronizarNotas(
    db: Db,
    zen: ReturnType<typeof createZen>,
    opcoes: { documentos: string[]; inicio: string; fim: string; modelos?: ModeloSync[] },
  ): Promise<ResultadoNotas> {
    // TODO: o laço que hoje está no sync-notas.ts (mesesDoPeriodo → para cada modelo:
    // buscar, converter, gravar). Em vez de console.log, some nas contagens; em vez de
    // console.warn, empurre a mensagem mascarada em `falhas`.
  }
  ```

- **`sync-notas.ts`** vira uma casca: lê argumentos, chama `sincronizarNotas`, imprime as
  contagens. O comportamento do comando não muda; confira rodando os testes.

Para o cadastro, já existe `trazerCadastroDoZen(db, cnpjs, { url, token })` em
`apps/ingest/src/cadastro-zen.ts` (respeita "o painel manda": só preenche vazios).

### Passo 5: o worker (`apps/ingest/src/worker.ts`)

Processo que fica rodando, pega pedidos da fila e faz o trabalho.

```ts
/**
 * Worker do ingest: consome a fila "sync-cliente" e traz do Zen o cadastro e as notas.
 *   pnpm --filter @zen/ingest worker
 */
import { createDb, sincronizacoes } from "@zen/db";
import { FILA_SYNC_CLIENTE, type PedidoSyncCliente } from "@zen/shared";
import { createZen } from "@zen/zen-client";
// ATENÇÃO: o projeto está na v12 do pg-boss. Confira em
// node_modules/pg-boss/dist/index.d.ts como a classe é exportada (default ou nomeada?)
// e a assinatura de work() antes de escrever este import.
import ??? from "pg-boss";

const { ZEN_URL, ZEN_TOKEN, DATABASE_URL } = process.env;
// TODO: sair com mensagem se faltar alguma variável (igual aos sync-*.ts).

const { db, fechar } = createDb(DATABASE_URL);
const zen = createZen({ url: ZEN_URL, token: ZEN_TOKEN });
const boss = new PgBoss(DATABASE_URL);
await boss.start();
await boss.createQueue(FILA_SYNC_CLIENTE);

await boss.work<PedidoSyncCliente>(FILA_SYNC_CLIENTE, async ([job]) => {
  const { cnpj, desde, origem } = job.data;
  // TODO 1: gravar em `sincronizacoes` com status "rodando" e iniciadoEm = agora.
  // TODO 2: trazerCadastroDoZen(db, [cnpj], { url, token }).
  // TODO 3: sincronizarNotas(db, zen, { documentos: [cnpj], inicio: desde, fim: hoje }).
  // TODO 4: atualizar a linha com status "ok" (ou "falhou"), terminadoEm e o resumo.
  // Se lançar erro, o pg-boss tenta de novo (configure retryLimit no send).
});

// Desligar limpo (Ctrl+C): parar o boss e fechar o banco.
process.on("SIGINT", async () => {
  await boss.stop();
  await fechar();
  process.exit(0);
});
```

Pontos de atenção:

- **Log só com contagens** e CNPJ mascarado (`rotuloCnpj` em `cadastro-zen.ts`). O token
  nunca aparece (o `ZenError` já guarda só o endpoint).
- **Um pedido por vez** (`batchSize` 1 / `teamSize` 1, conforme a versão): o zen-client já
  respeita um intervalo mínimo entre requisições, e várias sincronizações em paralelo só
  disputariam esse limite.
- **Simples e parcelamentos NÃO entram** no automático: são cobrados pelo SERPRO. Se quiser,
  faça depois um botão separado.

Script no `apps/ingest/package.json`:

```json
"worker": "node --env-file=../../.env src/worker.ts"
```

E para subir junto com o resto, no `package.json` da raiz, acrescente o worker ao `dev`:

```json
"dev": "pnpm db && pnpm migrate && pnpm --parallel --filter @zen/api --filter @zen/web --filter @zen/ingest dev"
```

(com um script `"dev": "node --env-file=../../.env --watch src/worker.ts"` no ingest), ou
deixe o worker num terminal próprio enquanto testa.

### Passo 6: a API publica o pedido

A API não conhece o token, mas pode **publicar** na fila. Para continuar testável (os
testes usam `criarServidor` sem banco), injete a fila como opção, do mesmo jeito que o
`integra` e o `fonteCnpj`:

1. **`apps/api/src/services/fila.ts`** (novo):

   ```ts
   import type { PedidoSyncCliente } from "@zen/shared";
   /** Quem publica pedidos de sincronização. Nos testes, um falso que só guarda os pedidos. */
   export type FilaSync = { pedir(pedido: PedidoSyncCliente): Promise<void> };
   ```

2. **`apps/api/src/index.ts`**: crie o `PgBoss`, `start()`, `createQueue(FILA_SYNC_CLIENTE)`
   e passe para `criarServidor(db, { ..., fila })` uma implementação de `FilaSync` que faz
   `boss.send(FILA_SYNC_CLIENTE, pedido, { singletonKey: pedido.cnpj, retryLimit: 3 })`.
   - `singletonKey` evita dois pedidos do mesmo CNPJ na fila ao mesmo tempo.
   - Pare o boss no `onClose` (já existe um gancho para o Integra; siga o mesmo padrão).

3. **`apps/api/src/servidor.ts`**: aceite `fila?: FilaSync` nas opções e repasse para
   `rotasClientes`.

4. **`apps/api/src/routes/clientes.ts`**, no `POST /clientes`, **depois** de gravar com
   sucesso:

   ```ts
   // TODO: se houver fila, gravar uma linha "na_fila" em sincronizacoes e pedir:
   // await fila.pedir({ cnpj, desde: <regra do passo 2>, origem: "cadastro" });
   // Se a fila falhar, o cliente continua cadastrado: registre o erro, não devolva 500.
   ```

### Passo 7: status na tela e botão manual

API:

- `GET /clientes/:cnpj/sincronizacao` → a última linha de `sincronizacoes` do cliente.
- `POST /clientes/:cnpj/sincronizar` → mesmo pedido, com `origem: "botao"` (para reprocessar
  ou para clientes cadastrados antes desta função existir).

O repasse do web (`app/painel-api/[...caminho]`) já aceita o prefixo `clientes`, então não
precisa mexer na lista `PERMITIDOS`.

Web (`apps/web`):

- Contrato `SincronizacaoCliente` em `packages/shared/src/contratos.ts`.
- Na ficha (`app/clientes/[cnpj]/page.tsx`), um cartão "Zen" com: situação (na fila,
  rodando, ok, falhou), quando terminou, contagens, e o botão **Sincronizar com o Zen**.
- Enquanto estiver `na_fila` ou `rodando`, atualize a cada poucos segundos
  (`router.refresh()` num `setInterval` dentro de um componente `"use client"`).
- Depois de cadastrar em `/clientes/novo`, a tela já vai para a ficha: o cartão mostra o
  progresso.

### Passo 8: testes

| O que testar | Como |
|---|---|
| `sincronizarNotas` | servidor HTTP falso do Zen (igual a `packages/zen-client/test/zen.test.ts`) + banco descartável, ou uma função `zen` falsa |
| API publica no cadastro | `criarServidor(db, { fila: falsa })`; confira que `pedir` foi chamado com o CNPJ limpo |
| API não publica se o cadastro falhar | CNPJ inválido / duplicado (409): `pedir` não chamado |
| Rota de status | validação 400 sem banco (padrão dos outros testes) |

Teste de ponta a ponta à mão: Postgres de pé, worker rodando, cadastre um cliente de
teste e veja a linha em `sincronizacoes` passar de `na_fila` → `rodando` → `ok`
(`pnpm --filter @zen/db db:studio`).

### Passo 9 (depois): rotina mensal automática

Com o pg-boss no worker, agendar é uma linha:

```ts
await boss.schedule("sync-mensal", "0 6 2 * *", {}, { tz: "America/Recife" }); // dia 2, 6h
```

e um `boss.work("sync-mensal", ...)` que pede um `sync-cliente` para cada cliente ativo.
Substitui rodar `sync:notas` à mão todo mês.

---

## 4. Checklist antes do commit

- [ ] Token do Zen só no `apps/ingest` (a API só publica na fila).
- [ ] Logs e `sincronizacoes.resumo` só com contagens; erros mascarados.
- [ ] Cadastro continua funcionando se a fila ou o worker estiverem fora do ar.
- [ ] `sync:notas` pela linha de comando continua igual.
- [ ] Simples/parcelamentos fora do automático (cobrados).
- [ ] `pnpm -r typecheck`, `pnpm -r test`, `pnpm check`, build do web.
- [ ] `CLAUDE.md` atualizado (fila, worker, tabela `sincronizacoes`, comando `worker`).

---

## 5. Enquanto não estiver pronto: o jeito manual

Depois de cadastrar o cliente em `/clientes/novo`:

```powershell
pnpm --filter @zen/ingest sync:clientes --cnpj <CNPJ>
pnpm --filter @zen/ingest sync:notas --cnpj <CNPJ> --inicio 2025-01-01 --fim 2026-12-31
```

O terminal só mostra contagens. Pode rodar de novo à vontade (não duplica).
