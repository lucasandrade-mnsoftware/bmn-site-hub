/**
 * PGMEI (DAS do MEI) no Integra Contador. Formato confirmado no trial do SERPRO (10/12/2026):
 * GERARDASPDF21 no endpoint Emitir, `dados: { periodoApuracao: "AAAAMM" }`, resposta com
 * `pdf` (base64), `razaoSocial` e `detalhamento[]` (número, vencimento, valores, composição).
 * Cada emissão é cobrada. O PGMEI não informa quais meses foram pagos.
 * No trial, o contribuinte de demonstração é 00000000000100.
 */
import { type SituacaoMesMei, situacaoMesMei } from "@zen/shared";
import { z } from "zod";
import { DfeError } from "./erros.ts";
import { type ClienteIntegra, ehAviso, type MensagemIntegra } from "./integra.ts";

const SISTEMA = "PGMEI";
export const SERVICOS_PGMEI = {
  gerarDasPdf: "GERARDASPDF21",
  dividaAtiva: "DIVIDAATIVA24",
} as const;
export const CNPJ_TRIAL_PGMEI = "00000000000100";

const ehMes = (mes: string) => /^\d{4}-(0[1-9]|1[0-2])$/.test(mes);

/** AAAAMMDD (texto ou número) → AAAA-MM-DD. */
const data = z.union([z.string(), z.number()]).transform((v, ctx) => {
  const m = /^(\d{4})(\d{2})(\d{2})$/.exec(String(v));
  if (!m) {
    ctx.addIssue({ code: "custom", message: "data fora do formato AAAAMMDD" });
    return z.NEVER;
  }
  return `${m[1]}-${m[2]}-${m[3]}`;
});

const valores = z.object({
  principal: z.number(),
  multa: z.number(),
  juros: z.number(),
  total: z.number(),
});

const resposta = z.array(
  z.object({
    // Mês sem guia (ex.: já pago) vem sem PDF, às vezes sem detalhamento: é "sem DAS", não erro.
    pdf: z.string().nullish(),
    cnpjCompleto: z.string(),
    razaoSocial: z.string().nullish(),
    detalhamento: z
      .array(
        z
          .object({
            /** AAAAMM, ou "Diversos" quando junta vários meses. */
            periodoApuracao: z.union([z.string(), z.number()]).transform(String),
            numeroDocumento: z.string(),
            dataVencimento: data,
            dataLimiteAcolhimento: data.nullish(),
            valores,
            composicao: z
              .array(
                z.object({
                  codigo: z.union([z.string(), z.number()]).transform(String),
                  denominacao: z.string(),
                  valores,
                }),
              )
              .nullish(),
          })
          // Mês sem guia pode vir com o item nulo: conta como "sem DAS".
          .nullable(),
      )
      .nullish(),
  }),
);

export type DasMei = {
  pdf: Buffer;
  numeroDocumento: string;
  /** AAAA-MM-DD */
  vencimento: string;
  /** AAAA-MM-DD: até quando o DAS pode ser pago. */
  pagarAte: string | null;
  valores: z.output<typeof valores>;
  /** INSS, ICMS e/ou ISS que compõem o DAS. */
  composicao: { codigo: string; denominacao: string; total: number }[];
};

/** DAS-MEI de um mês (AAAA-MM), com PDF. Cobrado. Sem DAS quando só vierem avisos. */
export async function gerarDasMei(
  integra: ClienteIntegra,
  cnpj: string,
  mes: string,
): Promise<{ das: DasMei | null; avisos: MensagemIntegra[] }> {
  if (!ehMes(mes)) throw new Error("Período deve ser AAAA-MM.");
  const idServico = SERVICOS_PGMEI.gerarDasPdf;
  const r = await integra.emitir(cnpj, {
    idSistema: SISTEMA,
    idServico,
    dados: { periodoApuracao: mes.replace("-", "") },
  });
  // Sem DAS, a Receita explica o motivo nem sempre com código "Aviso-": repassa tudo que não é sucesso.
  const avisos = r.mensagens.filter((m) => ehAviso(m) || !/^\[?Sucesso-/i.test(m.codigo));
  if (r.dados === null) return { das: null, avisos };
  const lido = resposta.safeParse(r.dados);
  if (!lido.success) {
    throw new DfeError(
      `Integra Contador ${SISTEMA}/${idServico}: resposta em formato inesperado (${lido.error.issues[0]?.path.join(".")}: ${lido.error.issues[0]?.message}).`,
      { servico: "Integra Contador" },
    );
  }
  const [primeiro] = lido.data;
  const det = primeiro?.detalhamento?.find((d) => d !== null);
  if (!primeiro?.pdf || !det) return { das: null, avisos };
  const pdf = Buffer.from(primeiro.pdf, "base64");
  if (pdf.subarray(0, 4).toString() !== "%PDF") {
    throw new DfeError(`Integra Contador ${SISTEMA}/${idServico}: o arquivo não é um PDF.`, {
      servico: "Integra Contador",
    });
  }
  return {
    das: {
      pdf,
      numeroDocumento: det.numeroDocumento,
      vencimento: det.dataVencimento,
      pagarAte: det.dataLimiteAcolhimento ?? null,
      valores: det.valores,
      composicao: (det.composicao ?? []).map((c) => ({
        codigo: c.codigo,
        denominacao: c.denominacao,
        total: c.valores.total,
      })),
    },
    avisos,
  };
}

const dividaSchema = z.array(
  z.object({
    periodoApuracao: z.union([z.string(), z.number()]).transform(String),
    tributo: z.string(),
    valor: z.number(),
    enteFederado: z.string(),
    situacaoDebito: z.string(),
  }),
);

export type DividaAtivaMei = {
  /** AAAA-MM */
  periodo: string;
  /** INSS, ICMS, ISS. */
  tributo: string;
  valor: number;
  /** União, estado ou município. */
  ente: string;
  /** Texto da Receita, ex.: "ENVIADO A PFN". */
  situacao: string;
};

/**
 * Débitos do MEI enviados para dívida ativa num ano-calendário (Consultar, cobrado). Só
 * vêm os meses com dívida; ano sem dívida = lista vazia. Formato confirmado no trial.
 */
export async function consultarDividaAtivaMei(
  integra: ClienteIntegra,
  cnpj: string,
  ano: number,
): Promise<{ dividas: DividaAtivaMei[]; avisos: MensagemIntegra[] }> {
  if (!Number.isInteger(ano) || ano < 2009 || ano > 2100) throw new Error(`Ano inválido: ${ano}`);
  const idServico = SERVICOS_PGMEI.dividaAtiva;
  const r = await integra.consultar(cnpj, {
    idSistema: SISTEMA,
    idServico,
    dados: { anoCalendario: String(ano) },
  });
  const avisos = r.mensagens.filter(ehAviso);
  if (r.dados === null) return { dividas: [], avisos };
  const lido = dividaSchema.safeParse(r.dados);
  if (!lido.success) {
    throw new DfeError(
      `Integra Contador ${SISTEMA}/${idServico}: resposta em formato inesperado (${lido.error.issues[0]?.path.join(".")}).`,
      { servico: "Integra Contador" },
    );
  }
  return {
    dividas: lido.data.map((d) => {
      const m = /^(\d{4})(\d{2})$/.exec(d.periodoApuracao);
      return {
        periodo: m ? `${m[1]}-${m[2]}` : d.periodoApuracao,
        tributo: d.tributo,
        valor: d.valor,
        ente: d.enteFederado,
        // A Receita manda com espaços duplos ("ENVIADO A  PFN").
        situacao: d.situacaoDebito.replace(/\s+/g, " ").trim(),
      };
    }),
    avisos,
  };
}

/** Resultado de um mês na varredura dos DAS-MEI (situação pela regra do @zen/shared). */
export type MesMeiConsultado = {
  /** AAAA-MM */
  periodo: string;
  situacao: SituacaoMesMei;
  /** Só em aberto: total e vencimento do DAS gerado. */
  valor: number | null;
  vencimento: string | null;
};

/**
 * Tenta gerar o DAS de cada mês (cobrado, uma emissão por mês) para saber o que está pago.
 * Erro (sem procuração, Receita fora) interrompe e sobe: o chamador grava o que veio antes.
 */
export async function consultarMesesMei(
  integra: ClienteIntegra,
  cnpj: string,
  meses: string[],
  aoConsultar: (m: MesMeiConsultado) => Promise<void>,
): Promise<void> {
  for (const periodo of meses) {
    const { das, avisos } = await gerarDasMei(integra, cnpj, periodo);
    await aoConsultar({
      periodo,
      situacao: situacaoMesMei(
        das !== null,
        avisos.map((a) => a.texto),
      ),
      valor: das?.valores.total ?? null,
      vencimento: das?.vencimento ?? null,
    });
  }
}
