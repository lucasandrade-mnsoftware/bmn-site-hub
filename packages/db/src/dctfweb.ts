/** Situação da DCTFWeb por mês (tabela `dctfweb_meses`). */
import { and, eq, sql } from "drizzle-orm";
import type { Db } from "./client.ts";
import { dctfwebMeses } from "./schema.ts";

/** O que se leu do PDF do recibo (o db não conhece o dfe-client: só os campos). */
export type ReciboMesDctfweb = {
  numeroRecibo: string | null;
  retificadora: boolean | null;
  transmitidaEm: string | null;
  debitosApurados: number | null;
  saldoPagar: number | null;
  tributos: { tributo: string; debito: number; saldo: number }[];
  origens: string[];
};

/**
 * Grava (ou atualiza) se o mês tem recibo. `aviso`: o que a Receita disse sem recibo.
 * `recibo`: valores lidos do PDF; null limpa (sem recibo ou leitura falhou); omitido mantém
 * os que já estavam (ex.: mês marcado como declarado por uma guia, sem ler recibo).
 */
export async function gravarMesDctfweb(
  db: Db,
  cliente: string,
  periodo: string,
  declarada: boolean,
  aviso: string | null,
  reciboLido?: ReciboMesDctfweb | null,
): Promise<void> {
  // Mês sem recibo nunca guarda valores de antes.
  const recibo = declarada ? reciboLido : null;
  const valores =
    recibo === undefined
      ? {}
      : {
          numeroRecibo: recibo?.numeroRecibo ?? null,
          retificadora: recibo?.retificadora ?? null,
          transmitidaEm: recibo?.transmitidaEm ? new Date(recibo.transmitidaEm) : null,
          debitosApurados: recibo?.debitosApurados ?? null,
          saldoPagar: recibo?.saldoPagar ?? null,
          detalhe: recibo ? { tributos: recibo.tributos, origens: recibo.origens } : null,
        };
  await db
    .insert(dctfwebMeses)
    .values({ cliente, periodo, declarada, aviso, ...valores })
    .onConflictDoUpdate({
      target: [dctfwebMeses.cliente, dctfwebMeses.periodo],
      set: { declarada, aviso, ...valores, consultadoEm: sql`now()` },
    });
}

/** O mês já tem recibo gravado (declarada = true)? */
export async function mesDctfwebDeclarado(
  db: Db,
  cliente: string,
  periodo: string,
): Promise<boolean> {
  const [m] = await db
    .select({ declarada: dctfwebMeses.declarada })
    .from(dctfwebMeses)
    .where(and(eq(dctfwebMeses.cliente, cliente), eq(dctfwebMeses.periodo, periodo)));
  return m?.declarada === true;
}
