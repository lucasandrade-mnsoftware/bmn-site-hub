/**
 * O trabalho de um pedido da fila "sync-cliente": traz do Zen o cadastro (só preenche
 * vazios: o painel manda) e as notas desde `desde`; depois, com o Integra Contador,
 * o Simples (PGDAS-D) e os parcelamentos, conforme o regime (integra-cliente.ts). Grava o
 * resultado na linha de `sincronizacoes`. Separado do worker para ser testável sem pg-boss.
 */
import { type Db, sincronizacoes } from "@zen/db";
import { type ClienteIntegra, mascararDocumentos } from "@zen/dfe-client";
import type { PedidoSyncCliente, ResumoSincronizacao } from "@zen/shared";
import type { createZen } from "@zen/zen-client";
import { eq, sql } from "drizzle-orm";
import { trazerCadastroDoZen } from "./cadastro-zen.ts";
import {
  anosSimples,
  regimeDoCliente,
  sincronizarParcelamentosCliente,
  sincronizarSimplesCliente,
} from "./integra-cliente.ts";
import { sincronizarNotas } from "./notas-sync.ts";

export type DependenciasSync = {
  db: Db;
  zen: ReturnType<typeof createZen>;
  /** Para o cadastro (trazerCadastroDoZen cria o próprio client). */
  configZen: { url: string; token: string };
  /** AAAA-MM-DD de hoje (fuso de Recife). */
  hoje: string;
  /** Sem ele (INTEGRA_* ausentes), Simples e parcelamentos ficam como "sem-integra". */
  integra?: ClienteIntegra;
};

export async function sincronizarCliente(
  deps: DependenciasSync,
  pedido: PedidoSyncCliente,
): Promise<ResumoSincronizacao> {
  const { db } = deps;
  await db
    .update(sincronizacoes)
    .set({ status: "rodando", iniciadoEm: sql`now()`, erro: null })
    .where(eq(sincronizacoes.id, pedido.sincronizacaoId));

  try {
    const cadastro = await trazerCadastroDoZen(db, [pedido.cnpj], deps.configZen);
    const notas = await sincronizarNotas(db, deps.zen, {
      documentos: [pedido.cnpj],
      inicio: pedido.desde,
      fim: deps.hoje,
    });
    // Depois do cadastro: o regime pode ter vindo do Zen agora.
    const regime = await regimeDoCliente(db, pedido.cnpj);
    // Integra é cobrado: só na sincronização automática do cadastro, não no botão.
    const integra = pedido.origem === "cadastro" ? deps.integra : undefined;
    const doCadastro = pedido.origem === "cadastro";
    const simples: ResumoSincronizacao["simples"] = !doCadastro
      ? undefined
      : integra
        ? await sincronizarSimplesCliente(
            db,
            integra,
            pedido.cnpj,
            regime,
            anosSimples(deps.hoje),
          ).catch((e: unknown) => ({
            situacao: "falhou" as const,
            anos: [],
            erro: mascararDocumentos((e as Error).message).slice(0, 200),
          }))
        : { situacao: "sem-integra", anos: [] };
    const parcelamentos: ResumoSincronizacao["parcelamentos"] = !doCadastro
      ? undefined
      : integra
        ? await sincronizarParcelamentosCliente(db, integra, pedido.cnpj, regime).catch(
            (e: unknown) => ({
              situacao: "falhou" as const,
              total: 0,
              ativos: 0,
              erro: mascararDocumentos((e as Error).message).slice(0, 200),
            }),
          )
        : { situacao: "sem-integra", total: 0, ativos: 0 };
    const resumo: ResumoSincronizacao = {
      cadastro:
        cadastro.gravados > 0 ? "trazido" : cadastro.ausentes > 0 ? "fora-do-zen" : "falhou",
      notas: notas.porModelo,
      falhasNotas: notas.falhas.length,
      simples,
      parcelamentos,
    };
    await db
      .update(sincronizacoes)
      .set({
        status: "ok",
        terminadoEm: sql`now()`,
        resumo,
        // Meses que falharam não derrubam a sincronização: ficam registrados.
        erro: notas.falhas.length > 0 ? notas.falhas.slice(0, 5).join(" | ") : null,
      })
      .where(eq(sincronizacoes.id, pedido.sincronizacaoId));
    return resumo;
  } catch (e) {
    await db
      .update(sincronizacoes)
      .set({
        status: "falhou",
        terminadoEm: sql`now()`,
        erro: mascararDocumentos((e as Error).message).slice(0, 500),
      })
      .where(eq(sincronizacoes.id, pedido.sincronizacaoId));
    throw e;
  }
}
