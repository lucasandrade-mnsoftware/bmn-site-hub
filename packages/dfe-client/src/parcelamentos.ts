/**
 * Integra Parcelamento: parcelamentos do Simples Nacional e do MEI no Integra Contador.
 *
 * Cada sistema tem cinco serviços, com códigos {prefixo}1..{prefixo}5 (catálogo oficial):
 *   1 GERARDAS (Emitir)  2 PARCELASPARAGERAR  3 PEDIDOSPARC  4 OBTERPARC  5 DETPAGTOPARC
 * Usamos PEDIDOSPARC (lista), OBTERPARC (detalhe), PARCELASPARAGERAR (parcelas que podem
 * ter guia) e GERARDAS (o PDF do DAS). Os dois últimos são por modalidade, não por número
 * de parcelamento: a Receita só deixa um parcelamento ativo por modalidade.
 *
 * Formatos conferidos no trial em 17/11/2026, nos 8 sistemas (o exemplo de OBTERPARC da
 * documentação tem JSON quebrado):
 * - PEDIDOSPARC: { parcelamentos: [{ numero, dataDoPedido, situacao, dataDaSituacao }] },
 *   igual em todos;
 * - OBTERPARC: os mesmos quatro campos, demonstrativoPagamentos (igual em todos) e a
 *   consolidação, que muda por sistema (PERTMEI tem consolidacoesRestanteDivida, RELPMEI
 *   tem alteracoesDividas no plural...). Essa parte é guardada como veio, sem interpretar.
 * - PARCELASPARAGERAR: { listaParcelas: [{ parcela: AAAAMM, valor }] } (a documentação
 *   diz listaParcela, no singular);
 * - GERARDAS: { docArrecadacaoPdfB64 } com o PDF;
 * - Datas são números AAAAMMDD; meses, AAAAMM.
 * - Com 7 ou mais parcelas em aberto, PARCELASPARAGERAR e GERARDAS respondem 400
 *   EntradaIncorreta-...-ER_N015: a guia só sai pelo portal do Simples ou pelo e-CAC.
 */
import type { SistemaParcelamento } from "@zen/shared";
import { z } from "zod";
import { DfeError } from "./erros.ts";
import { type ClienteIntegra, ehAviso, type MensagemIntegra } from "./integra.ts";

const PREFIXO: Record<SistemaParcelamento, number> = {
  PARCSN: 16,
  "PARCSN-ESP": 17,
  PERTSN: 18,
  RELPSN: 19,
  PARCMEI: 20,
  "PARCMEI-ESP": 21,
  PERTMEI: 22,
  RELPMEI: 23,
};

export const servicoParcelamento = {
  emitirDas: (s: SistemaParcelamento) => `GERARDAS${PREFIXO[s]}1`,
  parcelasParaEmitir: (s: SistemaParcelamento) => `PARCELASPARAGERAR${PREFIXO[s]}2`,
  pedidos: (s: SistemaParcelamento) => `PEDIDOSPARC${PREFIXO[s]}3`,
  detalhe: (s: SistemaParcelamento) => `OBTERPARC${PREFIXO[s]}4`,
};

/** 20160211 → "2016-02-11"; recusa data que não existe. */
const dataSchema = z
  .number()
  .int()
  .transform((n, ctx) => {
    const t = String(n);
    const iso = `${t.slice(0, 4)}-${t.slice(4, 6)}-${t.slice(6, 8)}`;
    const d = new Date(`${iso}T00:00:00Z`);
    if (t.length !== 8 || Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== iso) {
      ctx.addIssue({ code: "custom", message: "data AAAAMMDD inválida" });
      return z.NEVER;
    }
    return iso;
  });

/** 201602 → "2016-02". */
const mesSchema = z
  .number()
  .int()
  .transform((n, ctx) => {
    const t = String(n);
    const mes = Number(t.slice(4, 6));
    if (t.length !== 6 || mes < 1 || mes > 12) {
      ctx.addIssue({ code: "custom", message: "mês AAAAMM inválido" });
      return z.NEVER;
    }
    return `${t.slice(0, 4)}-${t.slice(4, 6)}`;
  });

const pedidoSchema = z.strictObject({
  numero: z.number().int().nonnegative(),
  dataDoPedido: dataSchema,
  situacao: z.string().min(1),
  dataDaSituacao: dataSchema,
});

const pedidosSchema = z.strictObject({ parcelamentos: z.array(pedidoSchema) });

const pagamentoSchema = z.strictObject({
  mesDaParcela: mesSchema,
  vencimentoDoDas: dataSchema,
  dataDeArrecadacao: dataSchema,
  valorPago: z.number(),
});

const parcelasSchema = z.strictObject({
  listaParcelas: z.array(z.strictObject({ parcela: mesSchema, valor: z.number() })),
});

const dasSchema = z.strictObject({ docArrecadacaoPdfB64: z.string().min(1) });

/** Partes que mudam por sistema: guardadas, não interpretadas. */
const blocoLivre = z.record(z.string(), z.unknown());

const detalheSchema = z.strictObject({
  ...pedidoSchema.shape,
  consolidacaoOriginal: blocoLivre.nullish(),
  alteracoesDivida: z.array(blocoLivre).nullish(),
  alteracoesDividas: z.array(blocoLivre).nullish(),
  consolidacoesRestanteDivida: z.array(blocoLivre).nullish(),
  demonstrativoPagamentos: z.array(pagamentoSchema).nullish(),
});

export type PedidoParcelamento = {
  numero: number;
  /** AAAA-MM-DD */
  dataPedido: string;
  situacao: string;
  /** AAAA-MM-DD */
  dataSituacao: string;
};

export type PagamentoParcela = {
  /** AAAA-MM */
  mes: string;
  /** AAAA-MM-DD */
  vencimento: string;
  /** AAAA-MM-DD */
  dataArrecadacao: string;
  valor: number;
};

export type DetalheParcelamento = PedidoParcelamento & {
  pagamentos: PagamentoParcela[];
  /** `dados` como veio do Integra (números originais), para guardar no banco. */
  original: Record<string, unknown>;
};

function erroFormato(sistema: string, servico: string, erro: z.ZodError): DfeError {
  // Só caminho e código do problema: os valores são dados do cliente.
  const onde = erro.issues
    .map((i) => `${i.path.map(String).join(".") || "(raiz)"}: ${i.code}`)
    .join("; ");
  return new DfeError(`Integra Contador ${sistema}/${servico}: formato inesperado (${onde}).`, {
    servico: "Integra Contador",
    cause: erro,
  });
}

const paraPedido = (p: z.output<typeof pedidoSchema>): PedidoParcelamento => ({
  numero: p.numero,
  dataPedido: p.dataDoPedido,
  situacao: p.situacao,
  dataSituacao: p.dataDaSituacao,
});

/** Todos os pedidos de parcelamento do CNPJ na modalidade (ativos e encerrados). */
export async function listarPedidosParcelamento(
  integra: ClienteIntegra,
  sistema: SistemaParcelamento,
  cnpj: string,
): Promise<PedidoParcelamento[]> {
  const idServico = servicoParcelamento.pedidos(sistema);
  const r = await integra.consultar(cnpj, { idSistema: sistema, idServico });
  // Sem `dados` (só avisos): nenhum pedido nessa modalidade.
  if (r.dados === null) return [];
  const lido = pedidosSchema.safeParse(r.dados);
  if (!lido.success) throw erroFormato(sistema, idServico, lido.error);
  return lido.data.parcelamentos.map(paraPedido);
}

/** Detalhe de um parcelamento; null se a Receita só devolveu avisos (ex.: não existe). */
export async function obterParcelamento(
  integra: ClienteIntegra,
  sistema: SistemaParcelamento,
  cnpj: string,
  numero: number,
): Promise<DetalheParcelamento | null> {
  const idServico = servicoParcelamento.detalhe(sistema);
  const r = await integra.consultar(cnpj, {
    idSistema: sistema,
    idServico,
    dados: { numeroParcelamento: numero },
  });
  if (r.dados === null) return null;
  const lido = detalheSchema.safeParse(r.dados);
  if (!lido.success) throw erroFormato(sistema, idServico, lido.error);
  return {
    ...paraPedido(lido.data),
    pagamentos: (lido.data.demonstrativoPagamentos ?? []).map((p) => ({
      mes: p.mesDaParcela,
      vencimento: p.vencimentoDoDas,
      dataArrecadacao: p.dataDeArrecadacao,
      valor: p.valorPago,
    })),
    original: r.dados as Record<string, unknown>,
  };
}

export type ParcelaParaEmitir = {
  /** AAAA-MM */
  mes: string;
  valor: number;
};

/**
 * Parcelas da modalidade que podem ter guia emitida agora (vencidas e a do mês).
 * Lista vazia quando a Receita só devolve avisos (ex.: ER_N008, não há parcelas).
 */
export async function listarParcelasParaEmitir(
  integra: ClienteIntegra,
  sistema: SistemaParcelamento,
  cnpj: string,
): Promise<{ parcelas: ParcelaParaEmitir[]; avisos: MensagemIntegra[] }> {
  const idServico = servicoParcelamento.parcelasParaEmitir(sistema);
  const r = await integra.consultar(cnpj, { idSistema: sistema, idServico });
  const avisos = r.mensagens.filter(ehAviso);
  if (r.dados === null) return { parcelas: [], avisos };
  const lido = parcelasSchema.safeParse(r.dados);
  if (!lido.success) throw erroFormato(sistema, idServico, lido.error);
  return {
    parcelas: lido.data.listaParcelas.map((p) => ({ mes: p.parcela, valor: p.valor })),
    avisos,
  };
}

/**
 * PDF do DAS de uma parcela (mês AAAA-MM). Sem PDF quando a Receita só devolve avisos,
 * como "o DAS do mês corrente só pode ser emitido a partir do dia X" (ER_N005).
 */
export async function emitirDasParcela(
  integra: ClienteIntegra,
  sistema: SistemaParcelamento,
  cnpj: string,
  mes: string,
): Promise<{ pdf: Buffer | null; avisos: MensagemIntegra[] }> {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(mes)) throw new Error("Mês da parcela deve ser AAAA-MM.");
  const idServico = servicoParcelamento.emitirDas(sistema);
  const r = await integra.emitir(cnpj, {
    idSistema: sistema,
    idServico,
    dados: { parcelaParaEmitir: Number(mes.replace("-", "")) },
  });
  const avisos = r.mensagens.filter(ehAviso);
  if (r.dados === null) return { pdf: null, avisos };
  const lido = dasSchema.safeParse(r.dados);
  if (!lido.success) throw erroFormato(sistema, idServico, lido.error);
  const pdf = Buffer.from(lido.data.docArrecadacaoPdfB64, "base64");
  if (pdf.subarray(0, 5).toString("latin1") !== "%PDF-") {
    throw new DfeError(`Integra Contador ${sistema}/${idServico}: o documento não é um PDF.`, {
      servico: "Integra Contador",
    });
  }
  return { pdf, avisos };
}
