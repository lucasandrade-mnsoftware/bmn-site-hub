/**
 * Registro e leitura das guias emitidas (tabela `guias`). Quem emite (api no painel, ingest
 * no envio automático) chama `registrarGuia` logo depois que a Receita devolve o PDF.
 */
import { and, desc, eq, inArray } from "drizzle-orm";
import type { Db } from "./client.ts";
import { guias, guiasPdf, type NovaGuia, type tipoGuia, usuarios } from "./schema.ts";

/** Valores da Receita (principal, multa, juros, total), quando ela devolve. */
export type ValoresGuia = { principal: number; multa: number; juros: number; total: number };

export async function registrarGuia(
  db: Db,
  guia: Omit<NovaGuia, "id" | "geradoEm" | "principal" | "multa" | "juros" | "total"> & {
    /** Só o que a Receita devolveu (a parcela só traz o total). */
    valores?: Partial<ValoresGuia> | null;
  },
): Promise<number> {
  const { valores, ...resto } = guia;
  const [g] = await db
    .insert(guias)
    .values({ ...resto, ...(valores ?? {}) })
    .returning({ id: guias.id });
  if (!g) throw new Error("Falha ao registrar a guia.");
  return g.id;
}

/** Marca a guia como mandada pelo WhatsApp (a marquinha do painel). */
export async function marcarGuiaEnviada(
  db: Db,
  guiaId: number,
  modo: "real" | "ensaio",
): Promise<void> {
  await db
    .update(guias)
    .set({ enviadaEm: new Date(), enviadaModo: modo })
    .where(eq(guias.id, guiaId));
}

/** Guarda o PDF de uma guia (FGTS: emitida no worker, baixada depois no painel). */
export async function salvarPdfGuia(db: Db, guiaId: number, pdf: Buffer): Promise<void> {
  await db
    .insert(guiasPdf)
    .values({ guiaId, pdf })
    .onConflictDoUpdate({ target: guiasPdf.guiaId, set: { pdf } });
}

/** PDF guardado da guia, ou null. */
export async function lerPdfGuia(db: Db, guiaId: number): Promise<Buffer | null> {
  const [l] = await db
    .select({ pdf: guiasPdf.pdf })
    .from(guiasPdf)
    .where(eq(guiasPdf.guiaId, guiaId));
  return l?.pdf ?? null;
}

/** Quais destas guias têm PDF guardado. */
export async function guiasComPdf(db: Db, ids: number[]): Promise<Set<number>> {
  if (ids.length === 0) return new Set();
  const linhas = await db
    .select({ id: guiasPdf.guiaId })
    .from(guiasPdf)
    .where(inArray(guiasPdf.guiaId, ids));
  return new Set(linhas.map((l) => l.id));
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
      enviadaEm: guias.enviadaEm,
      enviadaModo: guias.enviadaModo,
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
    return {
      ...l,
      composicao: d.composicao ?? [],
      geradoEm: l.geradoEm.toISOString(),
      enviadaEm: l.enviadaEm?.toISOString() ?? null,
    };
  });
}
