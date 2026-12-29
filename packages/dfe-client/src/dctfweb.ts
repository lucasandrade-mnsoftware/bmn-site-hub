/**
 * DCTFWeb (previdenciária) no Integra Contador. Formato confirmado no trial do SERPRO
 * (10/12/2026): `dados: { categoria: "GERAL_MENSAL", anoPA: "AAAA", mesPA: "MM" }` e
 * resposta `{ PDFByteArrayBase64 }`. Nenhum serviço devolve valores em campos: valor,
 * vencimento e totais só existem dentro do PDF. Nada aqui transmite declaração.
 *
 * - CONSRECIBO32 (Consultar): recibo da declaração transmitida; existir = mês declarado.
 * - CONSDECCOMPLETA33 (Consultar, cobrado): relatório da declaração completa (PDF), com os
 *   débitos de cada sistema de origem.
 * - GERARGUIA31 (Emitir, cobrado): guia da declaração transmitida. Vinda do eSocial é o DAE
 *   (Documento de Arrecadação do eSocial), que inclui o FGTS.
 * - CONSXMLDECLARACAO38 + TRANSDECLARACAO310: transmite a declaração em andamento (XML
 *   baixado, assinado com o certificado do escritório e enviado; `transmitirDeclaracaoDctfweb`).
 * No trial, o contribuinte de demonstração é 00000000000000 (mês 2027-11).
 */
import { z } from "zod";
import { DfeError } from "./erros.ts";
import { type ClienteIntegra, ehAviso, type MensagemIntegra } from "./integra.ts";

const SISTEMA = "DCTFWEB";
export const SERVICOS_DCTFWEB = {
  recibo: "CONSRECIBO32",
  declaracaoCompleta: "CONSDECCOMPLETA33",
  xml: "CONSXMLDECLARACAO38",
  transmitir: "TRANSDECLARACAO310",
  gerarGuia: "GERARGUIA31",
} as const;

const respostaPdf = z.object({ PDFByteArrayBase64: z.string().min(1) });

function dadosDoMes(mes: string) {
  const m = /^(\d{4})-(0[1-9]|1[0-2])$/.exec(mes);
  if (!m) throw new Error("Período deve ser AAAA-MM.");
  return { categoria: "GERAL_MENSAL", anoPA: m[1], mesPA: m[2] };
}

function pdfDe(dados: unknown, idServico: string): Buffer {
  const lido = respostaPdf.safeParse(dados);
  if (!lido.success) {
    throw new DfeError(
      `Integra Contador ${SISTEMA}/${idServico}: resposta em formato inesperado.`,
      {
        servico: "Integra Contador",
      },
    );
  }
  const pdf = Buffer.from(lido.data.PDFByteArrayBase64, "base64");
  if (pdf.subarray(0, 4).toString() !== "%PDF") {
    throw new DfeError(`Integra Contador ${SISTEMA}/${idServico}: o arquivo não é um PDF.`, {
      servico: "Integra Contador",
    });
  }
  return pdf;
}

/**
 * Recibo da DCTFWeb do mês (AAAA-MM), categoria geral mensal. Sem PDF quando a Receita só
 * devolve avisos (ex.: mês não declarado).
 */
export async function consultarReciboDctfweb(
  integra: ClienteIntegra,
  cnpj: string,
  mes: string,
): Promise<{ pdf: Buffer | null; avisos: MensagemIntegra[] }> {
  const idServico = SERVICOS_DCTFWEB.recibo;
  const r = await integra.consultar(cnpj, {
    idSistema: SISTEMA,
    idServico,
    dados: dadosDoMes(mes),
  });
  const avisos = r.mensagens.filter(ehAviso);
  // MG18 = o gerador do PDF do recibo falhou na Receita (visto 29/12/2026 em todos os
  // clientes): não diz nada sobre a declaração. Temporário, para não gravar "não declarada".
  const gerador = avisos.find((a) => a.codigo.includes("-MG18"));
  if (r.dados === null && gerador) {
    throw new DfeError(`Receita: ${gerador.texto} Tente mais tarde.`, {
      servico: "Integra Contador",
      codigo: "MG18",
      temporario: true,
    });
  }
  if (r.dados === null) return { pdf: null, avisos };
  return { pdf: pdfDe(r.dados, idServico), avisos };
}

/** Relatório da declaração completa do mês (PDF). Cobrado. Sem PDF quando só vierem avisos. */
export async function consultarDeclaracaoCompletaDctfweb(
  integra: ClienteIntegra,
  cnpj: string,
  mes: string,
): Promise<{ pdf: Buffer | null; avisos: MensagemIntegra[] }> {
  const idServico = SERVICOS_DCTFWEB.declaracaoCompleta;
  const r = await integra.consultar(cnpj, {
    idSistema: SISTEMA,
    idServico,
    dados: dadosDoMes(mes),
  });
  const avisos = r.mensagens.filter(ehAviso);
  if (r.dados === null) return { pdf: null, avisos };
  return { pdf: pdfDe(r.dados, idServico), avisos };
}

/** Guia (DAE/DARF) da DCTFWeb transmitida do mês. Cobrado. Sem PDF quando só vierem avisos. */
export async function gerarGuiaDctfweb(
  integra: ClienteIntegra,
  cnpj: string,
  mes: string,
  /** Só as receitas destes sistemas de origem (1 eSocial, 5 Sero, 6 Reinf CP, 7 Reinf RET, 8 MIT). Vazio = todas. */
  origens: number[] = [],
): Promise<{ pdf: Buffer | null; avisos: MensagemIntegra[] }> {
  const idServico = SERVICOS_DCTFWEB.gerarGuia;
  const r = await integra.emitir(cnpj, {
    idSistema: SISTEMA,
    idServico,
    dados:
      origens.length > 0
        ? { ...dadosDoMes(mes), idsSistemaOrigem: [...new Set(origens)].sort((a, b) => a - b) }
        : dadosDoMes(mes),
  });
  const avisos = r.mensagens.filter(ehAviso);
  if (r.dados === null) return { pdf: null, avisos };
  return { pdf: pdfDe(r.dados, idServico), avisos };
}

/**
 * A Receita recusa recibo e guia quando a declaração mais recente do mês está "Em Andamento"
 * (aberta e não transmitida): HTTP 400, código ...-DCTFWEB-MG10. Visto em produção 10/12/2026.
 */
export function ehDeclaracaoEmAndamento(e: unknown): boolean {
  return e instanceof DfeError && (/MG10$/.test(e.codigo ?? "") || /em andamento/i.test(e.message));
}

/**
 * A Receita recusa quando o cliente não deu procuração no e-CAC ao escritório (ou a
 * procuração não cobre o serviço): HTTP 403, AcessoNegado-ICGERENCIADOR-022. Visto em
 * produção 11/12/2026.
 */
export function ehSemProcuracao(e: unknown): boolean {
  return (
    e instanceof DfeError &&
    (e.status === 403 || /ICGERENCIADOR-022|procura[cç][aã]o autorizada/i.test(e.message))
  );
}

/**
 * Transmite a declaração em andamento do mês: baixa o XML (CONSXMLDECLARACAO38), assina
 * (`assinar`, com o certificado do escritório) e envia (TRANSDECLARACAO310, sem nova
 * tentativa). Devolve o número do recibo. Ato oficial: só chamar depois da confirmação.
 */
export async function transmitirDeclaracaoDctfweb(
  integra: ClienteIntegra,
  cnpj: string,
  mes: string,
  assinar: (xml: string) => string,
): Promise<{ numeroRecibo: string | null; avisos: MensagemIntegra[] }> {
  const r = await integra.consultar(cnpj, {
    idSistema: SISTEMA,
    idServico: SERVICOS_DCTFWEB.xml,
    dados: dadosDoMes(mes),
  });
  // O campo do XML não foi confirmado em produção: aceita o primeiro texto base64 que é XML.
  const xml = Object.values((r.dados ?? {}) as Record<string, unknown>)
    .filter((v): v is string => typeof v === "string")
    .map((v) => Buffer.from(v, "base64").toString("utf8"))
    .find((t) => t.trimStart().startsWith("<"));
  if (!xml) {
    throw new DfeError(
      `Integra Contador ${SISTEMA}/${SERVICOS_DCTFWEB.xml}: a Receita não devolveu o XML da declaração.`,
      { servico: "Integra Contador" },
    );
  }
  const t = await integra.transmitirDctfweb(cnpj, {
    idSistema: SISTEMA,
    idServico: SERVICOS_DCTFWEB.transmitir,
    dados: {
      ...dadosDoMes(mes),
      xmlAssinadoBase64: Buffer.from(assinar(xml), "utf8").toString("base64"),
    },
  });
  // dados = '{"NumeroRecibo":24781}' (texto) ou já objeto.
  const d = typeof t.dados === "string" ? JSON.parse(t.dados) : t.dados;
  const numero = (d as { NumeroRecibo?: unknown } | null)?.NumeroRecibo;
  return {
    numeroRecibo: numero == null ? null : String(numero),
    avisos: t.mensagens.filter(ehAviso),
  };
}
