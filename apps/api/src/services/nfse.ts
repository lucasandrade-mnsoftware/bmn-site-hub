/**
 * NFS-e gravadas pelo sync:notas (Q-Drive do Zen, tabela nfse_zen), um mês por vez.
 * As tabelas nfse/nfse_eventos são do ADN, que está parado.
 */
import { clientes, type Db, nfseZen } from "@zen/db";
import type { PainelNfse } from "@zen/shared";
import { and, desc, eq, gte, lt, sql } from "drizzle-orm";
import { limitesDoMes } from "./notas.ts";

export type FiltroNfse = {
  /** AAAA-MM; sem ele, o mês mais recente com notas. */
  mes?: string;
  cliente?: string;
};

export async function painelNfse(db: Db, filtro: FiltroNfse = {}): Promise<PainelNfse> {
  const base = filtro.cliente ? eq(nfseZen.cliente, filtro.cliente) : undefined;

  const mesSql = sql<string>`to_char(${nfseZen.dataEmissao}, 'YYYY-MM')`;
  const meses = await db
    .select({ mes: mesSql, quantidade: sql<number>`count(*)::int` })
    .from(nfseZen)
    .where(base)
    .groupBy(mesSql)
    .orderBy(desc(mesSql));

  const mes = filtro.mes ?? meses[0]?.mes ?? null;
  if (!mes) return { mes: null, meses, notas: [] };

  const [inicio, fim] = limitesDoMes(mes);
  const notas = await db
    .select({
      cliente: nfseZen.cliente,
      clienteNome: clientes.nome,
      zenId: nfseZen.zenId,
      numero: nfseZen.numero,
      papel: nfseZen.papel,
      prestadorNome: nfseZen.prestadorNome,
      prestadorDocumento: nfseZen.prestadorDocumento,
      tomadorNome: nfseZen.tomadorNome,
      tomadorDocumento: nfseZen.tomadorDocumento,
      dataEmissao: nfseZen.dataEmissao,
      competencia: nfseZen.competencia,
      valorLiquido: nfseZen.valorLiquido,
      municipio: nfseZen.municipio,
      cancelada: nfseZen.cancelada,
    })
    .from(nfseZen)
    .leftJoin(clientes, eq(clientes.cnpj, nfseZen.cliente))
    .where(and(base, gte(nfseZen.dataEmissao, inicio), lt(nfseZen.dataEmissao, fim)))
    .orderBy(desc(nfseZen.dataEmissao), desc(nfseZen.numero));

  // O ADN tinha intermediário; o Zen só diz prestador ou tomador.
  return {
    mes,
    meses,
    notas: notas.map((n) => ({ ...n, papel: n.papel === "prestador" ? "prestador" : "tomador" })),
  };
}
