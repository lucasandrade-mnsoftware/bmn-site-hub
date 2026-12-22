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
      set: {
        declarada,
        aviso,
        ...valores,
        // Recibo lido de novo: junta ao detalhe (mantém os débitos da declaração completa).
        ...(recibo
          ? {
              detalhe: sql`coalesce(${dctfwebMeses.detalhe}, '{}'::jsonb) || ${JSON.stringify(
                valores.detalhe,
              )}::jsonb`,
            }
          : {}),
        consultadoEm: sql`now()`,
      },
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

/** Débito do relatório da declaração completa (o db não conhece o dfe-client). */
export type DebitoMesDctfweb = { codigo: string; descricao: string; debito: number; saldo: number };

/**
 * Guarda os débitos da declaração completa no detalhe do mês (junta ao que o recibo gravou).
 * false se o mês não está gravado como declarado.
 */
export async function gravarDebitosDctfweb(
  db: Db,
  cliente: string,
  periodo: string,
  debitos: DebitoMesDctfweb[],
): Promise<boolean> {
  const novo = JSON.stringify({ debitos, debitosEm: new Date().toISOString() });
  const r = await db
    .update(dctfwebMeses)
    .set({ detalhe: sql`coalesce(${dctfwebMeses.detalhe}, '{}'::jsonb) || ${novo}::jsonb` })
    .where(
      and(
        eq(dctfwebMeses.cliente, cliente),
        eq(dctfwebMeses.periodo, periodo),
        eq(dctfwebMeses.declarada, true),
      ),
    )
    .returning({ periodo: dctfwebMeses.periodo });
  return r.length > 0;
}
