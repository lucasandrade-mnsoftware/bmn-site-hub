/** Situação da DCTFWeb por mês (tabela `dctfweb_meses`). */
import { sql } from "drizzle-orm";
import type { Db } from "./client.ts";
import { dctfwebMeses } from "./schema.ts";

/** Grava (ou atualiza) se o mês tem recibo. `aviso`: o que a Receita disse sem recibo. */
export async function gravarMesDctfweb(
  db: Db,
  cliente: string,
  periodo: string,
  declarada: boolean,
  aviso: string | null,
): Promise<void> {
  await db
    .insert(dctfwebMeses)
    .values({ cliente, periodo, declarada, aviso })
    .onConflictDoUpdate({
      target: [dctfwebMeses.cliente, dctfwebMeses.periodo],
      set: { declarada, aviso, consultadoEm: sql`now()` },
    });
}
