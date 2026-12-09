/**
 * NF-e, NFC-e e CT-e gravadas pelo sync:notas (Q-Drive do Zen). Uma consulta por mês:
 * com anos de notas de muitos clientes, mandar tudo de uma vez pesaria.
 */
import { clientes, type Db, documentosFiscais } from "@zen/db";
import type { NotaResumo, PainelNotas } from "@zen/shared";
import { and, desc, eq, gte, lt, sql } from "drizzle-orm";

export type FiltroNotas = {
  modelo: NotaResumo["modelo"];
  /** AAAA-MM; sem ele, o mês mais recente com notas. */
  mes?: string;
  cliente?: string;
};

/** "2026-11" → ["2026-11-01", "2026-12-01"] (fim exclusivo). */
export function limitesDoMes(mes: string): [string, string] {
  const ano = Number(mes.slice(0, 4));
  const m = Number(mes.slice(5, 7));
  const fim = m === 12 ? `${ano + 1}-01` : `${ano}-${String(m + 1).padStart(2, "0")}`;
  return [`${mes}-01`, `${fim}-01`];
}

export async function painelNotas(db: Db, filtro: FiltroNotas): Promise<PainelNotas> {
  const base = [
    eq(documentosFiscais.modelo, filtro.modelo),
    filtro.cliente ? eq(documentosFiscais.cliente, filtro.cliente) : undefined,
  ];

  const mesSql = sql<string>`to_char(${documentosFiscais.dataEmissao}, 'YYYY-MM')`;
  const meses = await db
    .select({ mes: mesSql, quantidade: sql<number>`count(*)::int` })
    .from(documentosFiscais)
    .where(and(...base))
    .groupBy(mesSql)
    .orderBy(desc(mesSql));

  const mes = filtro.mes ?? meses[0]?.mes ?? null;
  if (!mes) return { modelo: filtro.modelo, mes: null, meses, notas: [] };

  const [inicio, fim] = limitesDoMes(mes);
  const notas = await db
    .select({
      cliente: documentosFiscais.cliente,
      clienteNome: clientes.nome,
      chave: documentosFiscais.chave,
      modelo: documentosFiscais.modelo,
      serie: documentosFiscais.serie,
      numero: documentosFiscais.numero,
      emitenteNome: documentosFiscais.emitenteNome,
      emitenteDocumento: documentosFiscais.emitenteDocumento,
      destinatarioNome: documentosFiscais.destinatarioNome,
      destinatarioDocumento: documentosFiscais.destinatarioDocumento,
      valor: documentosFiscais.valor,
      dataEmissao: documentosFiscais.dataEmissao,
      cancelada: documentosFiscais.cancelada,
      movimento: documentosFiscais.movimento,
      arquivoId: documentosFiscais.arquivoId,
    })
    .from(documentosFiscais)
    .leftJoin(clientes, eq(clientes.cnpj, documentosFiscais.cliente))
    .where(
      and(
        ...base,
        gte(documentosFiscais.dataEmissao, inicio),
        lt(documentosFiscais.dataEmissao, fim),
      ),
    )
    .orderBy(desc(documentosFiscais.dataEmissao), desc(documentosFiscais.numero));

  return { modelo: filtro.modelo, mes, meses, notas };
}
