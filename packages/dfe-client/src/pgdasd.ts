/**
 * PGDAS-D (Simples Nacional) no Integra Contador: consultas, DAS e simulação de cálculo.
 *
 * Serviços (catálogo oficial, idSistema PGDASD):
 *   CONSDECLARACAO13 (Consultar)   declarações e DAS de um ano ou de um mês
 *   CONSULTIMADECREC14 (Consultar) PDFs da última declaração e do recibo de um mês
 *   CONSEXTRATO16 (Consultar)      PDF do extrato de um DAS
 *   GERARDAS12 (Emitir)            PDF do DAS de um mês já declarado
 *   TRANSDECLARACAO11 (Declarar)   usado SÓ com indicadorTransmissao=false: calcula o
 *                                  devido sem transmitir (ver ClienteIntegra.simular)
 *
 * Conferido no trial em 19/11/2026; diferenças em relação à documentação:
 * - a raiz da consulta por ano vem "anocalendario" (doc: anoCalendario);
 * - a data do DAS vem "datahoraEmissaoDas" (doc: dataHoraEmissaoDas), e as datas vêm
 *   como texto yyyyMMddHHmmss (doc: Number);
 * - a malha vem "" quando a declaração não está em malha;
 * - o GERARDAS devolve uma lista com "detalhamentoDas" (doc: detalhamento).
 * O trial ignora indicadorTransmissao=false e devolve uma "transmissão" pronta: a
 * resposta real da simulação só se confirma em produção.
 */
import { limparCnpj } from "@zen/shared";
import { z } from "zod";
import { DfeError } from "./erros.ts";
import { type ClienteIntegra, ehAviso, type MensagemIntegra } from "./integra.ts";

const SISTEMA = "PGDASD";

export const SERVICOS_PGDASD = {
  declaracoes: "CONSDECLARACAO13",
  ultimaDeclaracao: "CONSULTIMADECREC14",
  extratoDas: "CONSEXTRATO16",
  gerarDas: "GERARDAS12",
  declarar: "TRANSDECLARACAO11",
} as const;

// ---------------------------------------------------------------------------
// Conversões
// ---------------------------------------------------------------------------

const ehMes = (mes: string) => /^\d{4}-(0[1-9]|1[0-2])$/.test(mes);
const mesParaPa = (mes: string) => mes.replace("-", "");

/** 201801 (número ou texto) → "2018-01". */
const periodoSchema = z.union([z.number().int(), z.string()]).transform((v, ctx) => {
  const t = String(v);
  if (!/^\d{4}(0[1-9]|1[0-2])$/.test(t)) {
    ctx.addIssue({ code: "custom", message: "período AAAAMM inválido" });
    return z.NEVER;
  }
  return `${t.slice(0, 4)}-${t.slice(4, 6)}`;
});

/** "20220331152512" → "2022-03-31T15:25:12-03:00" (horário de Brasília). */
const dataHoraSchema = z.union([z.number().int(), z.string()]).transform((v, ctx) => {
  const t = String(v);
  const m = /^(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})$/.exec(t);
  if (!m) {
    ctx.addIssue({ code: "custom", message: "data yyyyMMddHHmmss inválida" });
    return z.NEVER;
  }
  return `${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:${m[6]}-03:00`;
});

/** "20180220" → "2018-02-20". */
const dataSchema = z.string().transform((t, ctx) => {
  const m = /^(\d{4})(\d{2})(\d{2})$/.exec(t);
  if (!m) {
    ctx.addIssue({ code: "custom", message: "data AAAAMMDD inválida" });
    return z.NEVER;
  }
  return `${m[1]}-${m[2]}-${m[3]}`;
});

const numero17 = z.string().regex(/^\d{17}$/);

function pdfDeBase64(base64: string, onde: string): Buffer {
  const pdf = Buffer.from(base64, "base64");
  if (pdf.subarray(0, 5).toString("latin1") !== "%PDF-") {
    throw new DfeError(`Integra Contador ${SISTEMA}/${onde}: o documento não é um PDF.`, {
      servico: "Integra Contador",
    });
  }
  return pdf;
}

function erroFormato(servico: string, erro: z.ZodError): DfeError {
  // Só caminho e código do problema: os valores são dados do cliente.
  const onde = erro.issues
    .map((i) => `${i.path.map(String).join(".") || "(raiz)"}: ${i.code}`)
    .join("; ");
  return new DfeError(`Integra Contador ${SISTEMA}/${servico}: formato inesperado (${onde}).`, {
    servico: "Integra Contador",
    cause: erro,
  });
}

const avisosDe = (mensagens: MensagemIntegra[]) => mensagens.filter(ehAviso);

// ---------------------------------------------------------------------------
// Declarações e DAS de um ano
// ---------------------------------------------------------------------------

export type OperacaoPgdas = {
  /** "Original", "Retificadora", "Geração de DAS", "DAS Avulso"... */
  tipo: string;
  declaracao: boolean;
  /** Número da declaração ou do DAS. */
  numero: string;
  /** ISO com fuso: transmissão ou emissão. */
  data: string;
  /** Só declaração; null fora da malha. */
  malha: string | null;
  /** Só DAS. */
  dasPago: boolean | null;
};

export type PeriodoPgdas = { periodo: string; operacoes: OperacaoPgdas[] };

const indiceDeclaracaoSchema = z.object({
  numeroDeclaracao: numero17,
  dataHoraTransmissao: dataHoraSchema,
  malha: z.string().nullish(),
});

const indiceDasSchema = z
  .object({
    numeroDas: numero17,
    datahoraEmissaoDas: dataHoraSchema.optional(),
    dataHoraEmissaoDas: dataHoraSchema.optional(),
    dasPago: z.boolean(),
  })
  .refine((d) => d.datahoraEmissaoDas ?? d.dataHoraEmissaoDas, {
    message: "DAS sem data de emissão",
  });

const operacaoSchema = z.strictObject({
  tipoOperacao: z.string().min(1),
  indiceDeclaracao: indiceDeclaracaoSchema.nullish(),
  indiceDas: indiceDasSchema.nullish(),
});

const periodoComOperacoes = z.strictObject({
  periodoApuracao: periodoSchema,
  operacoes: z.array(operacaoSchema),
});

const declaracoesSchema = z.strictObject({
  anocalendario: z.number().int().optional(),
  anoCalendario: z.number().int().optional(),
  periodos: z.array(periodoComOperacoes).nullish(),
  periodo: periodoComOperacoes.nullish(),
});

function paraOperacao(o: z.output<typeof operacaoSchema>): OperacaoPgdas {
  if (o.indiceDeclaracao) {
    const malha = o.indiceDeclaracao.malha?.trim();
    return {
      tipo: o.tipoOperacao,
      declaracao: true,
      numero: o.indiceDeclaracao.numeroDeclaracao,
      data: o.indiceDeclaracao.dataHoraTransmissao,
      malha: malha ? malha : null,
      dasPago: null,
    };
  }
  if (o.indiceDas) {
    return {
      tipo: o.tipoOperacao,
      declaracao: false,
      numero: o.indiceDas.numeroDas,
      data: (o.indiceDas.datahoraEmissaoDas ?? o.indiceDas.dataHoraEmissaoDas) as string,
      malha: null,
      dasPago: o.indiceDas.dasPago,
    };
  }
  throw new Error(`operação "${o.tipoOperacao}" sem índice de declaração nem de DAS`);
}

/**
 * Declarações e DAS do ano, por período. Lista vazia quando a Receita só devolve avisos
 * (ex.: nenhuma declaração no ano).
 */
export async function consultarDeclaracoesPgdas(
  integra: ClienteIntegra,
  cnpj: string,
  ano: number,
): Promise<PeriodoPgdas[]> {
  if (!Number.isInteger(ano) || ano < 2018 || ano > 2100) throw new Error(`Ano inválido: ${ano}`);
  const idServico = SERVICOS_PGDASD.declaracoes;
  const r = await integra.consultar(cnpj, {
    idSistema: SISTEMA,
    idServico,
    dados: { anoCalendario: String(ano) },
  });
  if (r.dados === null) return [];
  const lido = declaracoesSchema.safeParse(r.dados);
  if (!lido.success) throw erroFormato(idServico, lido.error);

  const periodos = lido.data.periodos ?? (lido.data.periodo ? [lido.data.periodo] : []);
  try {
    return periodos.map((p) => ({
      periodo: p.periodoApuracao,
      operacoes: p.operacoes.map(paraOperacao),
    }));
  } catch (erro) {
    throw new DfeError(`Integra Contador ${SISTEMA}/${idServico}: ${(erro as Error).message}.`, {
      servico: "Integra Contador",
      cause: erro,
    });
  }
}

// ---------------------------------------------------------------------------
// PDFs: última declaração/recibo e extrato do DAS
// ---------------------------------------------------------------------------

const arquivoSchema = z.object({ nomeArquivo: z.string().nullish(), pdf: z.string().min(1) });

const ultimaDeclaracaoSchema = z.object({
  numeroDeclaracao: numero17,
  recibo: arquivoSchema,
  declaracao: arquivoSchema,
  maed: z.object({ pdfNotificacao: z.string().nullish(), pdfDarf: z.string().nullish() }).nullish(),
});

export type DeclaracaoPgdas = {
  numeroDeclaracao: string;
  declaracao: Buffer;
  recibo: Buffer;
  /** Notificação e DARF da MAED (multa por atraso), quando houver. */
  maed: { notificacao: Buffer | null; darf: Buffer | null } | null;
};

/** PDFs da declaração mais recente do mês (e do recibo). null se só vierem avisos. */
export async function consultarUltimaDeclaracaoPgdas(
  integra: ClienteIntegra,
  cnpj: string,
  mes: string,
): Promise<{ resultado: DeclaracaoPgdas | null; avisos: MensagemIntegra[] }> {
  if (!ehMes(mes)) throw new Error("Período deve ser AAAA-MM.");
  const idServico = SERVICOS_PGDASD.ultimaDeclaracao;
  const r = await integra.consultar(cnpj, {
    idSistema: SISTEMA,
    idServico,
    dados: { periodoApuracao: mesParaPa(mes) },
  });
  const avisos = avisosDe(r.mensagens);
  if (r.dados === null) return { resultado: null, avisos };
  const lido = ultimaDeclaracaoSchema.safeParse(r.dados);
  if (!lido.success) throw erroFormato(idServico, lido.error);
  const d = lido.data;
  const maed =
    d.maed && (d.maed.pdfNotificacao || d.maed.pdfDarf)
      ? {
          notificacao: d.maed.pdfNotificacao ? pdfDeBase64(d.maed.pdfNotificacao, idServico) : null,
          darf: d.maed.pdfDarf ? pdfDeBase64(d.maed.pdfDarf, idServico) : null,
        }
      : null;
  return {
    resultado: {
      numeroDeclaracao: d.numeroDeclaracao,
      declaracao: pdfDeBase64(d.declaracao.pdf, idServico),
      recibo: pdfDeBase64(d.recibo.pdf, idServico),
      maed,
    },
    avisos,
  };
}

const extratoSchema = z.object({ numeroDas: numero17, extrato: arquivoSchema });

/** PDF do extrato de um DAS (composição por tributo). null se só vierem avisos. */
export async function consultarExtratoDas(
  integra: ClienteIntegra,
  cnpj: string,
  numeroDas: string,
): Promise<{ pdf: Buffer | null; avisos: MensagemIntegra[] }> {
  if (!/^\d{17}$/.test(numeroDas)) throw new Error("Número do DAS deve ter 17 dígitos.");
  const idServico = SERVICOS_PGDASD.extratoDas;
  const r = await integra.consultar(cnpj, { idSistema: SISTEMA, idServico, dados: { numeroDas } });
  const avisos = avisosDe(r.mensagens);
  if (r.dados === null) return { pdf: null, avisos };
  const lido = extratoSchema.safeParse(r.dados);
  if (!lido.success) throw erroFormato(idServico, lido.error);
  return { pdf: pdfDeBase64(lido.data.extrato.pdf, idServico), avisos };
}

// ---------------------------------------------------------------------------
// Gerar DAS
// ---------------------------------------------------------------------------

const valoresSchema = z.object({
  principal: z.number(),
  multa: z.number(),
  juros: z.number(),
  total: z.number(),
});

const dasGeradoSchema = z
  .array(
    z.object({
      pdf: z.string().min(1),
      cnpjCompleto: z.string(),
      detalhamentoDas: z
        .object({
          periodoApuracao: periodoSchema,
          numeroDocumento: numero17,
          dataVencimento: dataSchema,
          dataLimiteAcolhimento: dataSchema,
          valores: valoresSchema,
        })
        .optional(),
      detalhamento: z.unknown().optional(),
    }),
  )
  .min(1);

export type DasGerado = {
  pdf: Buffer;
  numeroDocumento: string | null;
  /** AAAA-MM-DD */
  vencimento: string | null;
  /** AAAA-MM-DD: até quando o DAS pode ser pago. */
  pagarAte: string | null;
  valores: z.output<typeof valoresSchema> | null;
};

/**
 * DAS de um mês já declarado (cobrado). `dataConsolidacao` (AAAA-MM-DD, futura) recalcula
 * multa e juros para pagar nessa data. Sem PDF quando só vierem avisos.
 */
export async function gerarDasPgdas(
  integra: ClienteIntegra,
  cnpj: string,
  mes: string,
  dataConsolidacao?: string,
): Promise<{ das: DasGerado | null; avisos: MensagemIntegra[] }> {
  if (!ehMes(mes)) throw new Error("Período deve ser AAAA-MM.");
  if (dataConsolidacao !== undefined && !/^\d{4}-\d{2}-\d{2}$/.test(dataConsolidacao)) {
    throw new Error("Data de consolidação deve ser AAAA-MM-DD.");
  }
  const idServico = SERVICOS_PGDASD.gerarDas;
  const r = await integra.emitir(cnpj, {
    idSistema: SISTEMA,
    idServico,
    dados: {
      periodoApuracao: mesParaPa(mes),
      ...(dataConsolidacao ? { dataConsolidacao: dataConsolidacao.replaceAll("-", "") } : {}),
    },
  });
  const avisos = avisosDe(r.mensagens);
  if (r.dados === null) return { das: null, avisos };
  const lido = dasGeradoSchema.safeParse(r.dados);
  if (!lido.success) throw erroFormato(idServico, lido.error);
  const [primeiro] = lido.data;
  if (!primeiro) return { das: null, avisos };
  const det = primeiro.detalhamentoDas;
  return {
    das: {
      pdf: pdfDeBase64(primeiro.pdf, idServico),
      numeroDocumento: det?.numeroDocumento ?? null,
      vencimento: det?.dataVencimento ?? null,
      pagarAte: det?.dataLimiteAcolhimento ?? null,
      valores: det?.valores ?? null,
    },
    avisos,
  };
}

// ---------------------------------------------------------------------------
// Calcular (simulação, sem transmitir)
// ---------------------------------------------------------------------------

export type PedidoCalculoPgdas = {
  /** AAAA-MM */
  mes: string;
  tipoDeclaracao: "original" | "retificadora";
  receitaInterna: number;
  receitaExterna: number;
  estabelecimentos: { cnpj: string; atividades: { idAtividade: number; valor: number }[] }[];
  folhasSalario?: { mes: string; valor: number }[];
};

const calculoSchema = z.object({
  idDeclaracao: z.string().nullish(),
  valoresDevidos: z.array(z.object({ codigoTributo: z.number().int(), valor: z.number() })),
});

export type CalculoPgdas = {
  valores: { codigoTributo: number; valor: number }[];
  avisos: MensagemIntegra[];
  /**
   * Preenchido se a Receita devolver um número de declaração, o que não deveria
   * acontecer numa simulação (no trial acontece: a resposta é fixa).
   */
  idDeclaracaoInesperado: string | null;
};

/** Monta o `dados` do TRANSDECLARACAO11 com indicadorTransmissao sempre false. */
export function montarSimulacaoPgdas(cnpj: string, p: PedidoCalculoPgdas): Record<string, unknown> {
  if (!ehMes(p.mes)) throw new Error("Período deve ser AAAA-MM.");
  const parcela = (valor: number) => ({
    valor,
    codigoOutroMunicipio: null,
    outraUf: null,
    isencoes: null,
    reducoes: null,
    qualificacoesTributarias: null,
    exigibilidadesSuspensas: null,
  });
  return {
    cnpjCompleto: limparCnpj(cnpj),
    pa: Number(mesParaPa(p.mes)),
    indicadorTransmissao: false,
    indicadorComparacao: false,
    declaracao: {
      tipoDeclaracao: p.tipoDeclaracao === "original" ? 1 : 2,
      receitaPaCompetenciaInterno: p.receitaInterna,
      receitaPaCompetenciaExterno: p.receitaExterna,
      receitaPaCaixaInterno: null,
      receitaPaCaixaExterno: null,
      valorFixoIcms: null,
      valorFixoIss: null,
      receitasBrutasAnteriores: null,
      folhasSalario:
        p.folhasSalario && p.folhasSalario.length > 0
          ? p.folhasSalario.map((f) => ({ pa: Number(mesParaPa(f.mes)), valor: f.valor }))
          : null,
      naoOptante: null,
      estabelecimentos: p.estabelecimentos.map((e) => ({
        cnpjCompleto: limparCnpj(e.cnpj),
        // A documentação pede para não mandar a lista quando o estabelecimento não teve receita.
        ...(e.atividades.length > 0
          ? {
              atividades: e.atividades.map((a) => ({
                idAtividade: a.idAtividade,
                valorAtividade: a.valor,
                receitasAtividade: [parcela(a.valor)],
              })),
            }
          : {}),
      })),
    },
    valoresParaComparacao: null,
  };
}

/** Quanto o mês deve pagar, sem transmitir a declaração (ClienteIntegra.simular). */
export async function calcularPgdas(
  integra: ClienteIntegra,
  cnpj: string,
  pedido: PedidoCalculoPgdas,
): Promise<CalculoPgdas> {
  const idServico = SERVICOS_PGDASD.declarar;
  const r = await integra.simular(cnpj, {
    idSistema: SISTEMA,
    idServico,
    dados: montarSimulacaoPgdas(cnpj, pedido),
  });
  const avisos = avisosDe(r.mensagens);
  if (r.dados === null) return { valores: [], avisos, idDeclaracaoInesperado: null };
  const lido = calculoSchema.safeParse(r.dados);
  if (!lido.success) throw erroFormato(idServico, lido.error);
  return {
    valores: lido.data.valoresDevidos,
    avisos,
    idDeclaracaoInesperado: lido.data.idDeclaracao?.trim() || null,
  };
}

/**
 * Total do Débito Declarado (exigível + suspenso) do PDF da declaração do PGDAS-D: o 9º valor
 * da linha (IRPJ, CSLL, COFINS, PIS, CPP, ICMS, IPI, ISS, Total). null se não achou.
 */
export function totalDebitoDeclaracaoPgdas(texto: string): number | null {
  const i = texto.search(/Total do D[ée]bito Declarado \(exig[íi]vel/);
  if (i < 0) return null;
  const valores = texto.slice(i).match(/\d{1,3}(?:\.\d{3})*,\d{2}/g) ?? [];
  const total = valores[8];
  return total ? Number(total.replace(/\./g, "").replace(",", ".")) : null;
}
