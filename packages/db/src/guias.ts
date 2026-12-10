/**
 * Registro e leitura das guias emitidas (tabela `guias`). Quem emite (api no painel, ingest
 * no envio automático) chama `registrarGuia` logo depois que a Receita devolve o PDF.
 */
import { and, desc, eq } from "drizzle-orm";
import type { Db } from "./client.ts";
import { guias, type NovaGuia, type tipoGuia, usuarios } from "./schema.ts";

/** Valores da Receita (principal, multa, juros, total), quando ela devolve. */
export type ValoresGuia = { principal: number; multa: number; juros: number; total: number };

export async function registrarGuia(
  db: Db,
  guia: Omit<NovaGuia, "id" | "geradoEm" | "principal" | "multa" | "juros" | "total"> & {
    /** Só o que a Receita devolveu (a parcela só traz o total). */
    valores?: Partial<ValoresGuia> | null;
  },
): Promise<void> {
  const { valores, ...resto } = guia;
  await db.insert(guias).values({ ...resto, ...(valores ?? {}) });
}

/** Guias emitidas, as mais recentes primeiro. Filtros opcionais por cliente e tipo. */
export async function listarGuias(
  db: Db,
  filtro: { cliente?: string; tipo?: (typeof tipoGuia.enumValues)[number] } = {},
) {
  const linhas = await db
    .select({
      id: guias.id,
      cliente: guias.cliente,
      tipo: guias.tipo,
      sistema: guias.sistema,
      numeroParcelamento: guias.numeroParcelamento,
      periodo: guias.periodo,
      numeroDocumento: guias.numeroDocumento,
      vencimento: guias.vencimento,
      pagarAte: guias.pagarAte,
      principal: guias.principal,
      multa: guias.multa,
      juros: guias.juros,
      total: guias.total,
      detalhe: guias.detalhe,
      origem: guias.origem,
      geradoEm: guias.geradoEm,
      geradoPor: usuarios.nome,
    })
    .from(guias)
    .leftJoin(usuarios, eq(usuarios.id, guias.geradoPor))
    .where(
      and(
        filtro.cliente ? eq(guias.cliente, filtro.cliente) : undefined,
        filtro.tipo ? eq(guias.tipo, filtro.tipo) : undefined,
      ),
    )
    .orderBy(desc(guias.periodo), desc(guias.geradoEm));
  return linhas.map(({ detalhe, ...l }) => {
    const d = (detalhe ?? {}) as {
      composicao?: { codigo: string; denominacao: string; total: number }[];
    };
    return { ...l, composicao: d.composicao ?? [], geradoEm: l.geradoEm.toISOString() };
  });
}
