/**
 * O trabalho de um pedido da fila "sync-cliente": traz do Zen o cadastro (só preenche
 * vazios: o painel manda) e as notas desde `desde`; depois, com o Integra Contador,
 * Simples, MEI e parcelamentos em cascata, parando no primeiro grupo em que o cliente cai
 * (integra-cliente.ts). Grava o
 * resultado na linha de `sincronizacoes`. Separado do worker para ser testável sem pg-boss.
 */
import { type Db, sincronizacoes } from "@zen/db";
import { type ClienteCnd, type ClienteIntegra, mascararDocumentos } from "@zen/dfe-client";
import type { PedidoSyncCliente, ResumoSincronizacao } from "@zen/shared";
import type { createZen } from "@zen/zen-client";
import { eq, sql } from "drizzle-orm";
import { trazerCadastroDoZen } from "./cadastro-zen.ts";
import { sincronizarCndCliente } from "./cnd-cliente.ts";
import {
  type ResumoIntegra,
  regimeDoCliente,
  sincronizarDctfwebCliente,
  sincronizarIntegraCliente,
  sincronizarPagamentosCliente,
  temFuncionariosDoCliente,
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
  /** Sem ele (CND_* ausentes), a certidão federal fica como "sem-cnd". */
  cnd?: ClienteCnd;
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
    // Etapas no terminal (CNPJ mascarado), para ver onde uma sincronização demora.
    const etapa = (m: string) =>
      console.log(
        `[sync] ${mascararDocumentos(pedido.cnpj)}: ${m} (${new Date().toLocaleTimeString("pt-BR")})`,
      );
    etapa("Zen: cadastro e notas");
    const cadastro = await trazerCadastroDoZen(db, [pedido.cnpj], deps.configZen);
    const notas = await sincronizarNotas(db, deps.zen, {
      documentos: [pedido.cnpj],
      inicio: pedido.desde,
      fim: deps.hoje,
    });
    // Depois do cadastro: o regime pode ter vindo do Zen agora.
    const regime = await regimeDoCliente(db, pedido.cnpj);
    etapa("Receita: Simples/MEI e parcelamentos");
    // Toda sincronização é completa: Zen + Receita (Integra e CND, cobrados).
    const doCadastro = true;
    // Sincronização do mês (agenda): só o mês anterior, sem os 12 meses nem a certidão
    // (essa já renova sozinha todo dia).
    const mensal = pedido.origem === "agenda";
    const vazio = { total: 0, ativos: 0 };
    const integra: ResumoIntegra | undefined = !doCadastro
      ? undefined
      : deps.integra
        ? await sincronizarIntegraCliente(
            db,
            deps.integra,
            pedido.cnpj,
            regime,
            deps.hoje,
            mensal,
          ).catch((e: unknown) => {
            const erro = mascararDocumentos((e as Error).message).slice(0, 200);
            return {
              simples: { situacao: "falhou" as const, anos: [], erro },
              mei: { situacao: "falhou" as const, dividas: 0, erro },
              parcelamentos: { situacao: "falhou" as const, ...vazio, erro },
            };
          })
        : {
            simples: { situacao: "sem-integra", anos: [] },
            mei: { situacao: "sem-integra", dividas: 0 },
            parcelamentos: { situacao: "sem-integra", ...vazio },
          };
    etapa("Receita: DCTFWeb (recibos e detalhamento)");
    // DCTFWeb: paralela à cascata (quem tem funcionários, mês anterior).
    const dctfweb: ResumoSincronizacao["dctfweb"] = !doCadastro
      ? undefined
      : deps.integra
        ? await sincronizarDctfwebCliente(
            db,
            deps.integra,
            pedido.cnpj,
            await temFuncionariosDoCliente(db, pedido.cnpj),
            deps.hoje,
            mensal,
          ).catch((e: unknown) => ({
            situacao: "falhou" as const,
            erro: mascararDocumentos((e as Error).message).slice(0, 200),
          }))
        : { situacao: "sem-integra" };
    // Pagamentos (PAGTOWEB, 1 consulta): DAS do Simples e guias da DCTFWeb. Uma vez só, para quem
    // é do Simples ou tem funcionários. Falha (ex.: procuração sem o serviço 00004) não derruba.
    if (
      doCadastro &&
      deps.integra &&
      (integra?.simples.situacao === "consultado" ||
        (await temFuncionariosDoCliente(db, pedido.cnpj)) === true)
    ) {
      etapa("Receita: pagamentos");
      await sincronizarPagamentosCliente(db, deps.integra, pedido.cnpj, deps.hoje, mensal).catch(
        (e: unknown) =>
          console.warn(
            `[sync] pagamentos: ${mascararDocumentos((e as Error).message).slice(0, 200)}`,
          ),
      );
    }
    etapa("Receita: certidão federal");
    // Certidão federal: independe do regime (1 consulta, cobrada; só no cadastro).
    const cnd: ResumoSincronizacao["cnd"] = mensal
      ? undefined
      : !doCadastro
        ? undefined
        : deps.cnd
          ? await sincronizarCndCliente(db, deps.cnd, pedido.cnpj)
          : { situacao: "sem-cnd" };
    const resumo: ResumoSincronizacao = {
      cadastro:
        cadastro.gravados > 0 ? "trazido" : cadastro.ausentes > 0 ? "fora-do-zen" : "falhou",
      notas: notas.porModelo,
      falhasNotas: notas.falhas.length,
      ...integra,
      dctfweb,
      cnd,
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
