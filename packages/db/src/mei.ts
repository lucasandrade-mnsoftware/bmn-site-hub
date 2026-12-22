/** Meses do DAS-MEI (tabela `mei_meses`). */
import { sql } from "drizzle-orm";
import type { Db } from "./client.ts";
import { meiMeses } from "./schema.ts";

/** Grava (ou atualiza) a situação de um mês. */
export async function gravarMesMei(
  db: Db,
  cliente: string,
  m: {
    periodo: string;
    situacao: "pago" | "aberto" | "nao_optante";
    valor: number | null;
    vencimento: string | null;
  },
): Promise<void> {
  await db
    .insert(meiMeses)
    .values({ cliente, ...m })
    .onConflictDoUpdate({
      target: [meiMeses.cliente, meiMeses.periodo],
      set: {
        situacao: m.situacao,
        valor: m.valor,
        vencimento: m.vencimento,
        consultadoEm: sql`now()`,
      },
    });
}
