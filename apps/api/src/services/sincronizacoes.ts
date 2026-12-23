/**
 * Sincronização de cliente com o Zen: a API cria a linha em `sincronizacoes` ("na_fila") e
 * publica o pedido; o worker do ingest atualiza a linha (rodando → ok/falhou).
 */
import { type Db, sincronizacoes } from "@zen/db";
import {
  inicioSyncCliente,
  type ResumoSincronizacao,
  type SincronizacaoCliente,
} from "@zen/shared";
import { and, desc, eq, inArray } from "drizzle-orm";
import type { FilaSync } from "./fila.ts";

const hojeRecife = () =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "America/Recife" }).format(new Date());

type Linha = typeof sincronizacoes.$inferSelect;

function paraContrato(l: Linha): SincronizacaoCliente {
  return {
    id: l.id,
    origem:
      l.origem === "botao" || l.origem === "abertura" || l.origem === "agenda"
        ? l.origem
        : "cadastro",
    status: l.status,
    pedidoEm: l.pedidoEm.toISOString(),
    iniciadoEm: l.iniciadoEm?.toISOString() ?? null,
    terminadoEm: l.terminadoEm?.toISOString() ?? null,
    desde: l.desde,
    resumo: (l.resumo as ResumoSincronizacao | null) ?? null,
    erro: l.erro,
  };
}

export async function ultimaSincronizacao(
  db: Db,
  cliente: string,
): Promise<SincronizacaoCliente | null> {
  const [l] = await db
    .select()
    .from(sincronizacoes)
    .where(eq(sincronizacoes.cliente, cliente))
    .orderBy(desc(sincronizacoes.pedidoEm))
    .limit(1);
  return l ? paraContrato(l) : null;
}

/**
 * Pede a sincronização. Se já houver uma esperando ou rodando para o cliente, devolve
 * essa em vez de criar outra (o Zen tem limite de requisições; duplicar só atrasaria).
 */
/**
 * Encerra a sincronização aberta do cliente (na fila ou rodando), para destravar o botão
 * quando o worker caiu no meio. false se não havia nenhuma aberta.
 */
export async function encerrarSincronizacao(db: Db, cliente: string): Promise<boolean> {
  const r = await db
    .update(sincronizacoes)
    .set({ status: "falhou", erro: "Encerrada no painel.", terminadoEm: new Date() })
    .where(
      and(
        eq(sincronizacoes.cliente, cliente),
        inArray(sincronizacoes.status, ["na_fila", "rodando"]),
      ),
    )
    .returning({ id: sincronizacoes.id });
  return r.length > 0;
}

export async function pedirSincronizacao(
  db: Db,
  fila: FilaSync,
  cliente: string,
  origem: "cadastro" | "botao" | "abertura",
): Promise<SincronizacaoCliente> {
  const [aberta] = await db
    .select()
    .from(sincronizacoes)
    .where(
      and(
        eq(sincronizacoes.cliente, cliente),
        inArray(sincronizacoes.status, ["na_fila", "rodando"]),
      ),
    )
    .orderBy(desc(sincronizacoes.pedidoEm))
    .limit(1);
  if (aberta) return paraContrato(aberta);

  const desde = inicioSyncCliente(hojeRecife());
  const [linha] = await db.insert(sincronizacoes).values({ cliente, origem, desde }).returning();
  if (!linha) throw new Error("Não foi possível registrar a sincronização.");

  try {
    const aceito = await fila.pedir({ sincronizacaoId: linha.id, cnpj: cliente, desde, origem });
    if (!aceito) {
      await db
        .update(sincronizacoes)
        .set({ status: "falhou", erro: "Já havia um pedido na fila para este cliente." })
        .where(eq(sincronizacoes.id, linha.id));
    }
  } catch (e) {
    await db
      .update(sincronizacoes)
      .set({ status: "falhou", erro: `Fila indisponível: ${(e as Error).message}`.slice(0, 300) })
      .where(eq(sincronizacoes.id, linha.id));
    throw e;
  }
  return (await ultimaSincronizacao(db, cliente)) ?? paraContrato(linha);
}
