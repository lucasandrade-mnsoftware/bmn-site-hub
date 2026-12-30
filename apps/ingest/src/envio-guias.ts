/**
 * Envio mensal da guia de parcelamento (Simples/MEI) pelo WhatsApp. Usado pelo worker (dia
 * 10 ou o próximo dia útil) e pelo comando `envio:guias`.
 *
 * Para cada parcelamento ativo de cliente ativo com "WhatsApp para envio" no cadastro:
 * 1. lista no Integra as parcelas que podem ter guia (vencidas e a do mês) — as de meses
 *    anteriores ao atual são as em atraso;
 * 2. emite a guia do mês (PDF);
 * 3. manda PDF + mensagem pelo Digisac;
 * 4. registra em `envios_guia` (único por cliente + modalidade + mês + ensaio: nunca duplica).
 *
 * Modo ensaio: tudo vai para o número do escritório (ENVIO_NUMERO_ENSAIO), com um aviso
 * no topo da mensagem dizendo para quem seria.
 */
import {
  clientes,
  type Db,
  enviosGuia,
  marcarGuiaEnviada,
  parcelamentos,
  registrarGuia,
} from "@zen/db";
import {
  type ClienteIntegra,
  emitirDasParcela,
  listarParcelasParaEmitir,
  mascararDocumentos,
} from "@zen/dfe-client";
import {
  mensagemGuia,
  numeroWhatsapp,
  type PedidoEnvioGuia,
  parcelamentoAtivo,
  tipoGuiaParcelamento,
} from "@zen/shared";
import { and, eq } from "drizzle-orm";
import type { CanalEnvio } from "./digisac.ts";

export type DependenciasEnvio = {
  db: Db;
  integra: ClienteIntegra;
  whatsapp: CanalEnvio;
  /** Número do escritório: com ele, nada vai para os clientes (modo ensaio). */
  numeroEnsaio: string | null;
};

export type ResultadoEnvio =
  | "enviado"
  | "ja-enviado"
  | "sem_contato"
  | "sem_guia"
  | "cliente-inativo";

/** Parcelamentos ativos de clientes ativos: um pedido por parcelamento, para o mês. */
export async function pedidosDoMes(db: Db, mes: string, cnpj?: string): Promise<PedidoEnvioGuia[]> {
  const linhas = await db
    .select({
      cnpj: parcelamentos.cliente,
      sistema: parcelamentos.sistema,
      numero: parcelamentos.numero,
      situacao: parcelamentos.situacao,
    })
    .from(parcelamentos)
    .innerJoin(clientes, eq(clientes.cnpj, parcelamentos.cliente))
    .where(and(eq(clientes.ativo, true), cnpj ? eq(parcelamentos.cliente, cnpj) : undefined));
  return linhas
    .filter((l) => parcelamentoAtivo(l.situacao))
    .map((l) => ({ cnpj: l.cnpj, sistema: l.sistema, numeroParcelamento: l.numero, mes }));
}

/** Atualiza a linha do envio. */
async function marcar(
  db: Db,
  id: number,
  dados: Partial<typeof enviosGuia.$inferInsert>,
): Promise<void> {
  await db.update(enviosGuia).set(dados).where(eq(enviosGuia.id, id));
}

export async function enviarGuia(
  deps: DependenciasEnvio,
  pedido: PedidoEnvioGuia,
): Promise<ResultadoEnvio> {
  const { db } = deps;
  const ensaio = deps.numeroEnsaio !== null;
  const { cnpj, sistema, mes } = pedido;

  // Reserva (ou reaproveita) a linha do mês. Já enviado: não manda de novo.
  await db
    .insert(enviosGuia)
    .values({
      cliente: cnpj,
      sistema,
      numeroParcelamento: pedido.numeroParcelamento,
      competencia: mes,
      ensaio,
    })
    .onConflictDoNothing();
  const [linha] = await db
    .select()
    .from(enviosGuia)
    .where(
      and(
        eq(enviosGuia.cliente, cnpj),
        eq(enviosGuia.sistema, sistema),
        eq(enviosGuia.competencia, mes),
        eq(enviosGuia.ensaio, ensaio),
      ),
    );
  if (!linha) throw new Error("Não foi possível registrar o envio.");
  if (linha.status === "enviado") return "ja-enviado";

  const [cliente] = await db
    .select({ nome: clientes.nome, whatsapp: clientes.whatsappEnvio, ativo: clientes.ativo })
    .from(clientes)
    .where(eq(clientes.cnpj, cnpj));
  if (!cliente?.ativo) {
    await marcar(db, linha.id, {
      status: "sem_contato",
      erro: "Cliente inativo ou fora do cadastro.",
    });
    return "cliente-inativo";
  }

  const numeroCliente = numeroWhatsapp(cliente.whatsapp);
  if (!numeroCliente && !ensaio) {
    await marcar(db, linha.id, {
      status: "sem_contato",
      erro: 'Cliente sem "WhatsApp para envio" válido no cadastro.',
    });
    return "sem_contato";
  }
  const destino = ensaio ? (deps.numeroEnsaio as string) : (numeroCliente as string);

  try {
    // 1. Parcelas que podem ter guia: a do mês + as vencidas (em atraso).
    const { parcelas, avisos } = await listarParcelasParaEmitir(deps.integra, sistema, cnpj);
    const doMes = parcelas.find((p) => p.mes === mes);
    const atrasadas = parcelas.filter((p) => p.mes < mes).map((p) => p.mes);
    if (!doMes) {
      await marcar(db, linha.id, {
        status: "sem_guia",
        mesesAtraso: atrasadas,
        erro:
          `A Receita não lista parcela de ${mes} para emitir.` +
          (avisos.length ? ` ${avisos.map((a) => a.texto).join(" ")}` : ""),
      });
      return "sem_guia";
    }

    // 2. A guia do mês.
    const das = await emitirDasParcela(deps.integra, sistema, cnpj, mes);
    if (!das.pdf) {
      await marcar(db, linha.id, {
        status: "sem_guia",
        valor: doMes.valor,
        mesesAtraso: atrasadas,
        erro: das.avisos.map((a) => a.texto).join(" ") || "A Receita não devolveu o PDF.",
      });
      return "sem_guia";
    }

    // Guia emitida (cobrada): fica registrada mesmo se a mensagem falhar.
    const guiaId = await registrarGuia(db, {
      cliente: cnpj,
      tipo: tipoGuiaParcelamento(sistema),
      sistema,
      numeroParcelamento: pedido.numeroParcelamento,
      periodo: mes,
      valores: { total: doMes.valor },
      origem: "envio",
    });

    // 3. Mensagem + PDF.
    let legenda = mensagemGuia({
      clienteNome: cliente.nome,
      sistema,
      numeroParcelamento: pedido.numeroParcelamento,
      mes,
      valor: doMes.valor,
      atrasadas,
    });
    if (ensaio) {
      const para = numeroCliente
        ? `…${numeroCliente.slice(-4)}`
        : "(cliente sem WhatsApp no cadastro)";
      legenda = `🧪 *ENSAIO* — seria enviado a ${cliente.nome}, WhatsApp ${para}.\n\n${legenda}`;
    }
    await deps.whatsapp.enviarPdf({
      numero: destino,
      pdf: das.pdf,
      nomeArquivo: `guia-parcelamento-${sistema.toLowerCase()}-${mes}.pdf`,
      legenda,
    });
    await marcarGuiaEnviada(db, guiaId, ensaio ? "ensaio" : "real");

    await marcar(db, linha.id, {
      status: "enviado",
      destino,
      valor: doMes.valor,
      mesesAtraso: atrasadas,
      enviadoEm: new Date(),
      erro: null,
    });
    return "enviado";
  } catch (e) {
    await marcar(db, linha.id, {
      status: "falhou",
      destino,
      erro: mascararDocumentos((e as Error).message).slice(0, 500),
    });
    throw e;
  }
}
