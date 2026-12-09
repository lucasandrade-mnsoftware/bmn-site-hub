# Guia do projeto: como funciona e onde mexer

Para quem vai mexer no código do painel da BMN. Explica como as peças se encaixam, onde
cada coisa mora e a receita para acrescentar algo novo sem quebrar as regras do projeto.

As regras completas (e o comportamento real das APIs) ficam no [`CLAUDE.md`](../CLAUDE.md)
da raiz; a pesquisa das fontes oficiais em [`apis-oficiais.md`](apis-oficiais.md). Para
automatizar a busca no Zen quando um cliente novo é cadastrado (fila + worker), veja
[`guia-cliente-novo.md`](guia-cliente-novo.md).

---

## 1. A ideia em uma frase

Fontes externas (Zen, Receita/SERPRO, SEFAZ/ADN) → **ingest** grava no **banco** →
**API** lê do banco → **web** mostra.

```
 Zen (Q-Drive, CND, CRM)   Integra Contador (SERPRO)   BrasilAPI (CNPJ)
          │                        │                         │
   packages/zen-client      packages/dfe-client              │
          │                        │                         │
          ▼                        ▼                         │
   apps/ingest  ── grava ──▶  Postgres (packages/db)         │
   (syncs: rodam no terminal)      │                         │
                                   ▼                         │
                              apps/api  ◀────────────────────┘
                     (Fastify; lê o banco; chama o Integra
                      só nas ações cobradas, na hora)
                                   │  JSON (contrato em packages/shared)
                                   ▼
                              apps/web (Next.js)
```

**Por que assim:** o token do Zen fica só no `apps/ingest`; a tela nunca fala com fonte
externa; a API é rápida porque só lê o banco; e o que custa dinheiro (Integra) acontece
só quando alguém clica.

---

## 2. Quem é quem

| Pasta | Papel | Pode importar |
|---|---|---|
| `packages/shared` | Tipos e funções puras (CNPJ, regras do Simples, tarefas) e o **contrato JSON** da API (`src/contratos.ts`). Sem código de servidor. | nada |
| `packages/zen-client` | Chamadas ao Zen + schemas (zod) que validam a resposta. | `shared` |
| `packages/dfe-client` | APIs oficiais com certificado (SEFAZ, ADN, Integra Contador). | `shared` |
| `packages/db` | Tabelas (Drizzle) e migrations do Postgres. | — |
| `apps/ingest` | Os `sync:*`: buscam nas fontes e gravam no banco. Único lugar com o token do Zen. | `zen-client`, `dfe-client`, `db`, `shared` |
| `apps/api` | Rotas REST (`src/routes`) e regras (`src/services`). Lê o banco. | `db`, `dfe-client` (só Integra), `shared` |
| `apps/web` | Telas (Next.js). Busca dados na API. | só `shared` |

Regra de ouro: **packages nunca importam apps; apps nunca importam outros apps.** Se duas
pontas precisam da mesma coisa, ela vai para `packages/shared` (se for pura) ou para o
package certo.

---

## 3. Receita: acrescentar um dado novo de ponta a ponta

Exemplo real: foi assim que a NFS-e do Zen entrou. Siga na ordem; cada passo tem teste.

### Passo 1: confirmar o formato real (probe)

A documentação do Zen erra em vários pontos. **Antes de escrever schema, rode o probe.**

1. Acrescente a consulta em `CONSULTAS_PERMITIDAS` de `packages/zen-client/scripts/probe.ts`
   (só leitura! nunca rotas que gravam: `importar*`, `cancelar*`, `PUT`...).
2. Acrescente uma sonda na lista `SONDAS`.
3. Rode: `pnpm --filter @zen/zen-client probe --cnpj <CNPJ> --inicio AAAA-MM-DD --fim AAAA-MM-DD`
4. As respostas cruas ficam em `probe-output/` (fora do git; **nunca** cole o conteúdo em
   conversa). O resumo do console só tem contagens e pode ser compartilhado.

Para APIs oficiais, o equivalente é `pnpm --filter @zen/dfe-client probe ...`.

### Passo 2: schema e busca no client

- Schema em `packages/zen-client/src/schemas/<módulo>/<coisa>.ts`, **estrito**: um formato
  inesperado deve falhar, não passar em silêncio. Converta para nomes em português e tipos
  certos (use os conversores de `schemas/conversores.ts`: datas, "True"/"False", valores).
- Função de busca em `src/zen.ts` (dentro de `createZen`) e export em `src/index.ts`.
- Teste em `test/<coisa>.test.ts` com **dados fictícios ou da collection de demonstração**.
- Confira o schema contra as respostas reais salvas pelo probe antes de seguir.

### Passo 3: tabela no banco

1. Edite `packages/db/src/schema.ts` (camelCase no TS; o banco fica em snake_case sozinho).
2. Gere a migration: `pnpm --filter @zen/db db:generate --name <nome-curto>`
3. **Nunca edite uma migration já aplicada.** Mudou de ideia? Gere outra.
4. O `pnpm dev` aplica as migrations pendentes sozinho.

### Passo 4: sync no ingest

- Conversão (dado do client → linha do banco) num arquivo puro em `apps/ingest/src/`,
  com teste em `apps/ingest/test/`.
- Gravação em `apps/ingest/src/gravar.ts`: **upsert dentro de transação** (rodar de novo
  não duplica).
- Comando em `apps/ingest/src/sync-<coisa>.ts` + script no `apps/ingest/package.json`.
- No console, **só contagens**. CNPJ aparece mascarado (`rotuloCnpj`, `mascararDocumentos`).

### Passo 5: contrato da API

Em `packages/shared/src/contratos.ts`, declare o formato JSON que a rota vai devolver
(datas como texto ISO). É esse tipo que API e web usam: se um lado mudar, o TypeScript
acusa no outro.

### Passo 6: rota na API

- Regra/consulta em `apps/api/src/services/<coisa>.ts`.
- Rota em `apps/api/src/routes/<coisa>.ts`, com `schema` do Fastify validando parâmetros
  (CNPJ, mês, etc.). Registre em `apps/api/src/servidor.ts`.
- Teste em `apps/api/test/` com `criarServidor(semBanco).inject(...)`: validação responde
  400 **sem tocar no banco**.
- Ação que custa dinheiro (Integra): rota **POST**, e só chama a fonte depois de conferir
  no banco que faz sentido.

### Passo 7: tela no web

- Função em `apps/web/lib/dados.ts` (usa `buscarApi`) e o tipo reexportado em
  `apps/web/lib/tipos.ts`.
- Página em `apps/web/app/<rota>/page.tsx`. Dado que depende da requisição fica dentro de
  `<Suspense>` (o Next está com `cacheComponents`).
- Componente interativo em `apps/web/components/` com `"use client"`.
- O navegador **não** chama a API direto. Se a tela precisa gravar algo, use o repasse
  `app/painel-api/[...caminho]` (acrescente o prefixo à lista `PERMITIDOS`) ou um Route
  Handler próprio (caso das ações cobradas).
- Rota nova? Rode `npx next typegen` dentro de `apps/web` para gerar os tipos.
- Item no menu: `apps/web/components/barra-lateral.tsx`.

### Passo 8: documentar

Atualize o `CLAUDE.md` (regras e comandos) e, se for fonte nova, o `apis-oficiais.md`.

---

## 4. Onde mexer, por tipo de mudança

| Quero... | Mexa em |
|---|---|
| Mudar uma tela | `apps/web/app/<rota>/page.tsx` e `apps/web/components/` |
| Mudar cor, fonte, tema | `apps/web/app/globals.css` (tokens `--color-*`) |
| Mudar uma regra de negócio pura (prazo, estado do mês, CNPJ) | `packages/shared/src/` + teste |
| Mudar o que a API devolve | `shared/src/contratos.ts` → `apps/api/src/services` → `apps/web` |
| Acrescentar coluna/tabela | `packages/db/src/schema.ts` + `db:generate` |
| Mudar como uma fonte é lida | `packages/zen-client` ou `packages/dfe-client` (+ probe) |
| Mudar o que o sync grava | `apps/ingest/src/` |
| Novo comando de sync | `apps/ingest/src/sync-*.ts` + `apps/ingest/package.json` |
| Item no menu lateral | `apps/web/components/barra-lateral.tsx` |

---

## 5. Convenções que pegam quem chega

- **Português** em nomes de código, mensagens e commits (Conventional Commits:
  `feat: ...`, `fix(web): ...`). Erros de digitação que vêm do Zen ficam como estão
  (`CnjpClient`, `Logadouro`).
- **Arquivos e pastas em minúsculas** (o servidor de produção é Linux).
- Imports relativos **com `.ts`** no final; `import type` para tipos.
- Dependência comum? Versão no `catalog:` do `pnpm-workspace.yaml` da raiz. Instale sempre
  da raiz (`pnpm --filter @zen/<pacote> add <dep>`); um único `pnpm-lock.yaml`.
- Valores em reais: `numeric` no banco, número com 2 casas no TS (o Zen manda float: use
  `valorZen`).
- **Não altere o `tsconfig.json` do `apps/web`** (é gerado pelo Next).

---

## 6. Segurança e dados de clientes

- Token do Zen, senhas e certificados: só no `.env` da raiz (fora do git). Nunca em log,
  mensagem de erro ou variável `NEXT_PUBLIC_`.
- Certificados `.pfx` ficam fora do repositório.
- Testes usam **dados fictícios** ou da collection de demonstração do Zen. Nunca dados
  reais de clientes.
- `probe-output/` nunca vai para o git nem para conversas.
- O sistema **nunca transmite declaração** do PGDAS-D: só simula (`ClienteIntegra.simular`
  recusa qualquer pedido sem `indicadorTransmissao: false`).

---

## 7. Antes de dar commit

Rode na raiz:

```powershell
pnpm -r typecheck     # tipos de todos os pacotes
pnpm -r test          # testes
pnpm check            # Biome: formatação, lint, imports
pnpm --filter @zen/web build
```

Tudo verde? Commit em português, no padrão:

```powershell
git add -A
git commit -m @'
feat: descrição curta do que mudou

- detalhe 1
- detalhe 2
'@
```

(o `'@` precisa ficar no começo da linha)

---

## 8. Comandos do dia a dia

```powershell
pnpm install                    # dependências (sempre na raiz)
pnpm dev                        # Postgres + migrations + API (3333) + web (3000)
pnpm migrate                    # só aplica migrations pendentes
pnpm --filter @zen/db db:studio # navegar nas tabelas
pnpm --filter @zen/ingest sync:notas --cnpj <CNPJ> --inicio AAAA-MM-DD --fim AAAA-MM-DD
```

A lista completa de comandos está no fim do [`CLAUDE.md`](../CLAUDE.md).

---

## 9. Situação atual (dez/2026)

- **Notas**: NF-e, NFC-e, CT-e e NFS-e vêm do **Zen** (`sync:notas`). O código das APIs
  oficiais da SEFAZ e do ADN continua no `dfe-client`, parado.
- **NFC-e de PE**: o Zen não captura; a tela fica vazia para clientes daqui.
- **Simples e parcelamentos**: Integra Contador (cobrado por consulta).
- **Cadastro de clientes**: o painel manda; o Zen só preenche campos vazios.
- **Cliente novo**: o cadastro dispara a fila `sync-cliente`; o worker do ingest traz cadastro e
  notas do Zen sozinho (precisa do `pnpm dev` rodando, que sobe o worker).
- **Ainda não existe**: login, rotina mensal agendada (hoje `sync:notas` roda à mão), servidor
  MCP e webhook do eDoc (citados no `CLAUDE.md` como plano).
