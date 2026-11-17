import { type Db, nfse } from "@zen/db";
import type { NfseResumo } from "@zen/shared";
import { desc, eq, sql } from "drizzle-orm";

export type FiltroNfse = { cliente?: string };

/** NFS-e mais recentes primeiro, sem o XML (que fica só no banco). */
export async function listarNfse(db: Db, filtro: FiltroNfse = {}): Promise<NfseResumo[]> {
  const linhas = await db
    .select({
      cliente: nfse.cliente,
      // O nome do cliente vem da parte da nota que é ele.
      clienteNome: sql<string | null>`case ${nfse.papel}
        when 'prestador' then ${nfse.prestadorNome}
        when 'tomador' then ${nfse.tomadorNome}
        else ${nfse.intermediarioNome} end`,
      chave: nfse.chave,
      papel: nfse.papel,
      numero: nfse.numero,
      competencia: nfse.competencia,
      dataEmissao: nfse.dataEmissao,
      prestadorNome: nfse.prestadorNome,
      prestadorDocumento: nfse.prestadorDocumento,
      tomadorNome: nfse.tomadorNome,
      tomadorDocumento: nfse.tomadorDocumento,
      codigoServico: nfse.codigoServico,
      descricaoServico: nfse.descricaoServico,
      valorServico: nfse.valorServico,
      valorLiquido: nfse.valorLiquido,
      valorIss: nfse.valorIss,
      issRetido: nfse.issRetido,
      cancelada: nfse.cancelada,
    })
    .from(nfse)
    .where(filtro.cliente ? eq(nfse.cliente, filtro.cliente) : undefined)
    .orderBy(desc(nfse.dataEmissao));

  return linhas.map((l) => ({ ...l, dataEmissao: l.dataEmissao.toISOString() }));
}
