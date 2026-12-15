/**
 * Um pedido da fila `fgts-guias`: roda o robô para o cliente e a competência e grava o
 * resultado em `fgts_emissoes` (as linhas, sem o PDF; o PDF já ficou em `guias_pdf`).
 * Separado do worker para ser testável sem pg-boss.
 */
import { type Db, fgtsEmissoes } from "@zen/db";
import { mascararDocumentos } from "@zen/dfe-client";
import type { LinhaFgts, PedidoFgts } from "@zen/shared";
import { eq } from "drizzle-orm";
import type { DependenciasFgts } from "./emitir.ts";
import type { LinhaGuiaFgts } from "./leitura.ts";

/** AAAA-MM → MM/AAAA (como o portal). */
export const periodoParaCompetencia = (periodo: string) =>
  `${periodo.slice(5, 7)}/${periodo.slice(0, 4)}`;

/** Linha para guardar/mostrar: sem o PDF (que fica em guias_pdf) e sem dados extras. */
export function paraLinhaFgts(l: LinhaGuiaFgts): LinhaFgts {
  return {
    tipo: l.tipo,
    vencimento: l.vencimento,
    valor: l.valor,
    via: l.via,
    status: l.status,
    detalhe: l.detalhe,
    ...(l.comoPdf ? { comoPdf: l.comoPdf } : {}),
    guiaId: l.guiaId ?? null,
  };
}

export async function processarPedidoFgts(
  deps: DependenciasFgts,
  pedido: PedidoFgts,
  emitir: (
    deps: DependenciasFgts,
    cnpjs: string[],
    competencia: string,
  ) => Promise<LinhaGuiaFgts[]>,
): Promise<LinhaFgts[]> {
  const db: Db = deps.db;
  await db
    .update(fgtsEmissoes)
    .set({ status: "rodando", erro: null })
    .where(eq(fgtsEmissoes.id, pedido.emissaoId));
  try {
    const linhas = (
      await emitir(deps, [pedido.cnpj], periodoParaCompetencia(pedido.competencia))
    ).map(paraLinhaFgts);
    await db
      .update(fgtsEmissoes)
      .set({ status: "ok", linhas, terminadoEm: new Date() })
      .where(eq(fgtsEmissoes.id, pedido.emissaoId));
    return linhas;
  } catch (e) {
    await db
      .update(fgtsEmissoes)
      .set({
        status: "falhou",
        erro: mascararDocumentos((e as Error).message).slice(0, 500),
        terminadoEm: new Date(),
      })
      .where(eq(fgtsEmissoes.id, pedido.emissaoId));
    throw e;
  }
}
