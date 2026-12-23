/** Pagamentos federais (tabela `pagamentos`, do PAGTOWEB). */
import { sql } from "drizzle-orm";
import type { Db } from "./client.ts";
import { pagamentos } from "./schema.ts";

/** Upsert dos pagamentos de um cliente (o mesmo documento só atualiza). */
export async function gravarPagamentos(
  db: Db,
  cliente: string,
  lista: {
    numeroDocumento: string;
    tipo: string | null;
    codigoReceita: string | null;
    periodo: string | null;
    dataArrecadacao: string | null;
    valorTotal: number;
    bruto: unknown;
  }[],
): Promise<void> {
  if (lista.length === 0) return;
  await db
    .insert(pagamentos)
    .values(lista.map(({ bruto, ...p }) => ({ cliente, ...p, detalhe: bruto })))
    .onConflictDoUpdate({
      target: [pagamentos.cliente, pagamentos.numeroDocumento],
      set: {
        tipo: sql`excluded.tipo`,
        codigoReceita: sql`excluded.codigo_receita`,
        periodo: sql`excluded.periodo`,
        dataArrecadacao: sql`excluded.data_arrecadacao`,
        valorTotal: sql`excluded.valor_total`,
        detalhe: sql`excluded.detalhe`,
        sincronizadoEm: sql`now()`,
      },
    });
}
