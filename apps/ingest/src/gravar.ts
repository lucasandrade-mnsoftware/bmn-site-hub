/**
 * Gravação no banco. Cada lote é uma transação com os documentos E o cursor: se algo
 * falhar no meio, nem os documentos nem o cursor mudam, e o próximo sync repete o lote.
 */
import { cursoresDistribuicao, type Db, nfse, nfseEventos } from "@zen/db";
import { and, eq, getTableColumns, inArray, type SQL, sql } from "drizzle-orm";
import type { LoteNfse } from "./nfse.ts";

type Fonte = (typeof cursoresDistribuicao.$inferInsert)["fonte"];

/** camelCase → snake_case, igual ao `casing: "snake_case"` do Drizzle. */
const snake = (nome: string) => nome.replace(/[A-Z]/g, (l) => `_${l.toLowerCase()}`);

/**
 * `set` do ON CONFLICT DO UPDATE com o valor novo (excluded) de cada coluna, menos as
 * da chave e as listadas em `manter`. sincronizadoEm vira now().
 */
function atualizarComExcluded(
  tabela: typeof nfse,
  chave: string[],
  manter: string[] = [],
): Record<string, SQL> {
  const set: Record<string, SQL> = {};
  for (const nome of Object.keys(getTableColumns(tabela))) {
    if (chave.includes(nome) || manter.includes(nome)) continue;
    set[nome] = nome === "sincronizadoEm" ? sql`now()` : sql.raw(`excluded."${snake(nome)}"`);
  }
  return set;
}

export async function lerCursor(db: Db, fonte: Fonte, documento: string): Promise<number> {
  const [linha] = await db
    .select({ ultNsu: cursoresDistribuicao.ultNsu })
    .from(cursoresDistribuicao)
    .where(
      and(eq(cursoresDistribuicao.fonte, fonte), eq(cursoresDistribuicao.documento, documento)),
    );
  return linha?.ultNsu ?? 0;
}

export async function gravarLoteNfse(
  db: Db,
  consultado: string,
  lote: LoteNfse,
  ultNsu: number,
): Promise<void> {
  await db.transaction(async (tx) => {
    if (lote.notas.length > 0) {
      await tx
        .insert(nfse)
        .values(lote.notas)
        .onConflictDoUpdate({
          target: [nfse.cliente, nfse.chave],
          // cancelada não vem do XML da nota: é recalculada pelos eventos logo abaixo.
          set: atualizarComExcluded(nfse, ["cliente", "chave"], ["cancelada"]),
        });
    }

    if (lote.eventos.length > 0) {
      // Evento não muda depois de registrado.
      await tx.insert(nfseEventos).values(lote.eventos).onConflictDoNothing();
    }

    // Nota e cancelamento podem chegar em lotes diferentes, em qualquer ordem.
    const chaves = [...new Set([...lote.notas, ...lote.eventos].map((d) => d.chave))];
    if (chaves.length > 0) {
      const canceladas = tx
        .select({ chave: nfseEventos.chave })
        .from(nfseEventos)
        .where(and(eq(nfseEventos.cancela, true), inArray(nfseEventos.chave, chaves)));
      await tx
        .update(nfse)
        .set({ cancelada: true, sincronizadoEm: sql`now()` })
        .where(and(eq(nfse.cancelada, false), inArray(nfse.chave, canceladas)));
    }

    await tx
      .insert(cursoresDistribuicao)
      .values({ fonte: "nfse", documento: consultado, ultNsu })
      .onConflictDoUpdate({
        target: [cursoresDistribuicao.fonte, cursoresDistribuicao.documento],
        // O cursor nunca anda para trás.
        set: {
          ultNsu: sql`greatest(${cursoresDistribuicao.ultNsu}, excluded.ult_nsu)`,
          atualizadoEm: sql`now()`,
        },
      });
  });
}
