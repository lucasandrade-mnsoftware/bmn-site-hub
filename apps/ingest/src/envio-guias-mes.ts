/**
 * Envio mensal das guias de apuração pelo WhatsApp, no dia ENVIO_GUIAS_DIA, junto com as de
 * parcelamento: DAS do Simples, DAS-MEI e guia da DCTFWeb da competência anterior.
 *
 * Quem recebe:
 * - DAS do Simples: mês declarado no banco (`simples_operacoes`), sem DAS pago (receita 3333)
 *   e que não está marcado como sem valor devido;
 * - DAS-MEI: cliente de regime MEI;
 * - DCTFWeb: cliente com "Tem funcionários" e sem guia paga do mês.
 * Já enviada (guia do tipo + mês com origem "envio") não é emitida de novo. Cada emissão é cobrada.
 * Fora: FGTS (robô no portal) e PGFN (captcha), que continuam pelo painel.
 */
import {
  clientes,
  type Db,
  gravarMesMei,
  guias,
  marcarGuiaEnviada,
  pagamentos,
  registrarGuia,
  simplesOperacoes,
  simplesSemValor,
} from "@zen/db";
import {
  type ClienteIntegra,
  gerarDasMei,
  gerarDasPgdas,
  gerarGuiaDctfweb,
  lerPdfGuiaDctfweb,
} from "@zen/dfe-client";
import {
  ehPagamentoDctfweb,
  mesCurtoAno,
  numeroWhatsapp,
  type PedidoEnvioPdfGuia,
  situacaoMesMei,
} from "@zen/shared";
import { and, eq } from "drizzle-orm";
import type { CanalEnvio } from "./digisac.ts";

export type TipoGuiaMes = "das_simples" | "das_mei" | "dctfweb";
export type PedidoGuiaMes = { cnpj: string; tipo: TipoGuiaMes; periodo: string };

export const FILA_ENVIO_GUIA_MES = "envio-guia-mes";

const NOME: Record<TipoGuiaMes, string> = {
  das_simples: "DAS do Simples Nacional",
  das_mei: "DAS do MEI",
  dctfweb: "guia da DCTFWeb (INSS)",
};

export type DependenciasGuiaMes = {
  db: Db;
  integra: ClienteIntegra;
  whatsapp: CanalEnvio;
  numeroEnsaio: string | null;
};

/** Competência anterior ao mês de AAAA-MM-DD. */
export function competenciaAnterior(hoje: string): string {
  const d = new Date(`${hoje.slice(0, 7)}-01T12:00:00Z`);
  d.setUTCMonth(d.getUTCMonth() - 1);
  return d.toISOString().slice(0, 7);
}

/** Pedidos do mês: um por cliente ativo e tipo de guia em que ele se enquadra. */
export async function pedidosGuiasDoMes(db: Db, periodo: string): Promise<PedidoGuiaMes[]> {
  const ativos = await db
    .select({
      cnpj: clientes.cnpj,
      regime: clientes.regimeTributario,
      funcionarios: clientes.temFuncionarios,
    })
    .from(clientes)
    .where(eq(clientes.ativo, true));
  const declarados = new Set(
    (
      await db
        .select({ c: simplesOperacoes.cliente })
        .from(simplesOperacoes)
        .where(and(eq(simplesOperacoes.periodo, periodo), eq(simplesOperacoes.declaracao, true)))
    ).map((l) => l.c),
  );
  const semValor = new Set(
    (
      await db
        .select({ c: simplesSemValor.cliente })
        .from(simplesSemValor)
        .where(eq(simplesSemValor.periodo, periodo))
    ).map((l) => l.c),
  );
  const pedidos: PedidoGuiaMes[] = [];
  for (const c of ativos) {
    if (declarados.has(c.cnpj) && !semValor.has(c.cnpj)) {
      pedidos.push({ cnpj: c.cnpj, tipo: "das_simples", periodo });
    }
    if (c.regime === "mei") pedidos.push({ cnpj: c.cnpj, tipo: "das_mei", periodo });
    if (c.funcionarios) pedidos.push({ cnpj: c.cnpj, tipo: "dctfweb", periodo });
  }
  return pedidos;
}

/** Já paga pelo PAGTOWEB (o que já foi sincronizado)? O PGMEI não informa pagamento. */
async function jaPaga(db: Db, p: PedidoGuiaMes): Promise<boolean> {
  if (p.tipo === "das_mei") return false;
  const pagos = await db
    .select({ codigo: pagamentos.codigoReceita, detalhe: pagamentos.detalhe })
    .from(pagamentos)
    .where(and(eq(pagamentos.cliente, p.cnpj), eq(pagamentos.periodo, p.periodo)));
  return pagos.some((g) =>
    p.tipo === "das_simples"
      ? g.codigo === "3333"
      : ehPagamentoDctfweb(
          g.codigo,
          (g.detalhe as { desmembramentos?: [] } | null)?.desmembramentos ?? [],
        ),
  );
}

type Emitida = {
  pdf: Buffer;
  numeroDocumento: string | null;
  vencimento: string | null;
  pagarAte: string | null;
  total: number | null;
  valores: Record<string, number> | null;
  detalhe?: unknown;
};

/** Emite na Receita (cobrado). null + motivo quando ela não emite. */
async function emitir(
  db: Db,
  integra: ClienteIntegra,
  p: PedidoGuiaMes,
): Promise<Emitida | { motivo: string }> {
  if (p.tipo === "das_simples") {
    const { das, avisos } = await gerarDasPgdas(integra, p.cnpj, p.periodo);
    if (!das) return { motivo: avisos.map((a) => a.texto).join(" ") || "Sem DAS." };
    return {
      pdf: das.pdf,
      numeroDocumento: das.numeroDocumento,
      vencimento: das.vencimento,
      pagarAte: das.pagarAte,
      total: das.valores?.total ?? null,
      valores: das.valores,
    };
  }
  if (p.tipo === "das_mei") {
    const { das, avisos } = await gerarDasMei(integra, p.cnpj, p.periodo);
    // A mesma emissão diz se o mês está pago ou em aberto (a sincronização do mês não emite).
    await gravarMesMei(db, p.cnpj, {
      periodo: p.periodo,
      situacao: situacaoMesMei(
        das !== null,
        avisos.map((a) => a.texto),
      ),
      valor: das?.valores.total ?? null,
      vencimento: das?.vencimento ?? null,
    });
    if (!das) return { motivo: avisos.map((a) => a.texto).join(" ") || "Sem DAS." };
    return {
      pdf: das.pdf,
      numeroDocumento: das.numeroDocumento,
      vencimento: das.vencimento,
      pagarAte: das.pagarAte,
      total: das.valores?.total ?? null,
      valores: das.valores,
      detalhe: { composicao: das.composicao },
    };
  }
  const r = await gerarGuiaDctfweb(integra, p.cnpj, p.periodo);
  if (!r.pdf) return { motivo: r.avisos.map((a) => a.texto).join(" ") || "Sem guia." };
  const lido = await lerPdfGuiaDctfweb(r.pdf);
  return {
    pdf: r.pdf,
    numeroDocumento: lido?.numeroDocumento ?? null,
    vencimento: lido?.vencimento ?? null,
    pagarAte: lido?.pagarAte ?? null,
    total: lido?.total ?? null,
    valores:
      lido?.total != null
        ? Object.fromEntries(
            (["principal", "multa", "juros", "total"] as const).flatMap((k) =>
              lido[k] === null ? [] : [[k, lido[k]]],
            ),
          )
        : null,
  };
}

const reais = (v: number) =>
  v.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export function mensagemGuiaMes(d: {
  clienteNome: string;
  tipo: TipoGuiaMes;
  periodo: string;
  total: number | null;
  vencimento: string | null;
}): string {
  return [
    `Olá, ${d.clienteNome}! 👋`,
    "",
    `Segue a ${NOME[d.tipo]} da competência *${mesCurtoAno(d.periodo)}*.`,
    "",
    ...(d.total !== null ? [`💰 Valor: *R$ ${reais(d.total)}*`] : []),
    ...(d.vencimento ? [`📅 Vencimento: *${d.vencimento.split("-").reverse().join("/")}*`] : []),
    "",
    "Qualquer dúvida, é só responder esta mensagem.",
    "",
    "BMN Contabilidade Estratégica",
  ].join("\n");
}

export type ResultadoGuiaMes = "enviado" | "ja-enviado" | "paga" | "sem_contato" | "sem_guia";

export async function enviarGuiaMes(
  deps: DependenciasGuiaMes,
  p: PedidoGuiaMes,
): Promise<{ resultado: ResultadoGuiaMes; motivo?: string }> {
  const { db } = deps;
  const ensaio = deps.numeroEnsaio !== null;
  // shortcut: guia emitida e com envio falho conta como enviada (não reemite, é cobrada); o
  // log mostra a falha. Se virar problema, guardar "enviada" na guia.
  const [ja] = await db
    .select({ id: guias.id })
    .from(guias)
    .where(and(eq(guias.cliente, p.cnpj), eq(guias.tipo, p.tipo), eq(guias.periodo, p.periodo)))
    .limit(1);
  if (ja) return { resultado: "ja-enviado" };
  if (await jaPaga(db, p)) return { resultado: "paga" };

  const [cliente] = await db
    .select({ nome: clientes.nome, whatsapp: clientes.whatsappEnvio })
    .from(clientes)
    .where(eq(clientes.cnpj, p.cnpj));
  const numeroCliente = numeroWhatsapp(cliente?.whatsapp);
  if (!cliente || (!numeroCliente && !ensaio)) return { resultado: "sem_contato" };

  const g = await emitir(db, deps.integra, p);
  if ("motivo" in g) return { resultado: "sem_guia", motivo: g.motivo };

  const guiaId = await registrarGuia(db, {
    cliente: p.cnpj,
    tipo: p.tipo,
    periodo: p.periodo,
    numeroDocumento: g.numeroDocumento,
    vencimento: g.vencimento,
    pagarAte: g.pagarAte,
    valores: g.valores,
    detalhe: g.detalhe ?? null,
    origem: "envio",
  });

  await mandar(deps, guiaId, cliente.nome, numeroCliente, {
    tipo: p.tipo,
    periodo: p.periodo,
    total: g.total,
    vencimento: g.vencimento,
    pdf: g.pdf,
  });
  return { resultado: "enviado" };
}

/** Manda uma guia já gerada no painel (o PDF vem no pedido; não emite de novo). */
export async function enviarPdfGuia(
  deps: DependenciasGuiaMes,
  p: PedidoEnvioPdfGuia,
): Promise<"enviado" | "sem_contato"> {
  const [cliente] = await deps.db
    .select({ nome: clientes.nome, whatsapp: clientes.whatsappEnvio })
    .from(clientes)
    .where(eq(clientes.cnpj, p.cnpj));
  const numeroCliente = numeroWhatsapp(cliente?.whatsapp);
  if (!cliente || (!numeroCliente && deps.numeroEnsaio === null)) return "sem_contato";
  await mandar(deps, p.guiaId, cliente.nome, numeroCliente, {
    ...p,
    pdf: Buffer.from(p.pdf, "base64"),
  });
  return "enviado";
}

/** WhatsApp ao cliente (no ensaio, ao número de ensaio com o aviso na legenda). */
async function mandar(
  deps: DependenciasGuiaMes,
  guiaId: number,
  clienteNome: string,
  numeroCliente: string | null,
  g: {
    tipo: TipoGuiaMes;
    periodo: string;
    total: number | null;
    vencimento: string | null;
    pdf: Buffer;
  },
): Promise<void> {
  const ensaio = deps.numeroEnsaio !== null;
  let legenda = mensagemGuiaMes({
    clienteNome,
    tipo: g.tipo,
    periodo: g.periodo,
    total: g.total,
    vencimento: g.vencimento,
  });
  if (ensaio) {
    const para = numeroCliente
      ? `…${numeroCliente.slice(-4)}`
      : "(cliente sem WhatsApp no cadastro)";
    legenda = `🧪 *ENSAIO* — seria enviado a ${clienteNome}, WhatsApp ${para}.\n\n${legenda}`;
  }
  await deps.whatsapp.enviarPdf({
    numero: ensaio ? (deps.numeroEnsaio as string) : (numeroCliente as string),
    pdf: g.pdf,
    nomeArquivo: `${g.tipo.replace("_", "-")}-${g.periodo}.pdf`,
    legenda,
  });
  await marcarGuiaEnviada(deps.db, guiaId, ensaio ? "ensaio" : "real");
}
