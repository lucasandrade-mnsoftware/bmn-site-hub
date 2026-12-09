/**
 * Distribuição de DF-e do Ambiente Nacional (SOAP): NFeDistribuicaoDFe (NT 2014.002)
 * e CTeDistribuicaoDFe (NT 2015.002). Mesmo leiaute distDFeInt/retDistDFeInt nos dois.
 *
 * Regras que valem para os dois serviços (NT 2014.002 v1.40, jul/2026):
 * - o certificado precisa ter o mesmo CNPJ base (8 dígitos) do interessado;
 * - lotes de até 50 documentos, em ordem crescente de NSU;
 * - só os últimos 90 dias (NF-e) ficam disponíveis;
 * - o NSU só é gerado a partir do primeiro uso do serviço, e para quem ficar
 *   mais de 60 dias sem consultar a geração é interrompida (sem retroativo);
 * - chegou em ultNSU == maxNSU (ou cStat 137): esperar 1 hora, senão 656.
 */
import { z } from "zod";
import {
  CODIGO_UF,
  descompactar,
  documentoDoInteressado,
  escaparXml,
  type Interessado,
  leitorXml,
  mascararDocumentos,
  type Uf,
} from "./comum.ts";
import { ConsumoIndevidoError, DfeError } from "./erros.ts";
import type { Transporte } from "./transporte.ts";

export type AmbienteSefaz = "producao" | "homologacao";

export type ServicoDistribuicao = {
  nome: "NF-e" | "CT-e";
  urls: Record<AmbienteSefaz, string>;
  /** Namespace do WSDL; também compõe a action do SOAP. */
  wsdl: string;
  metodo: string;
  elementoDados: string;
  /** Namespace do distDFeInt. */
  namespace: string;
  versao: string;
};

export const DISTRIBUICAO_NFE: ServicoDistribuicao = {
  nome: "NF-e",
  urls: {
    producao: "https://www1.nfe.fazenda.gov.br/NFeDistribuicaoDFe/NFeDistribuicaoDFe.asmx",
    homologacao: "https://hom1.nfe.fazenda.gov.br/NFeDistribuicaoDFe/NFeDistribuicaoDFe.asmx",
  },
  wsdl: "http://www.portalfiscal.inf.br/nfe/wsdl/NFeDistribuicaoDFe",
  metodo: "nfeDistDFeInteresse",
  elementoDados: "nfeDadosMsg",
  namespace: "http://www.portalfiscal.inf.br/nfe",
  versao: "1.01",
};

/** Versão 1.00 e URLs de produção/homologação: conferir com o probe antes de usar em produção. */
export const DISTRIBUICAO_CTE: ServicoDistribuicao = {
  nome: "CT-e",
  urls: {
    producao: "https://www1.cte.fazenda.gov.br/CTeDistribuicaoDFe/CTeDistribuicaoDFe.asmx",
    homologacao: "https://hom1.cte.fazenda.gov.br/CTeDistribuicaoDFe/CTeDistribuicaoDFe.asmx",
  },
  wsdl: "http://www.portalfiscal.inf.br/cte/wsdl/CTeDistribuicaoDFe",
  metodo: "cteDistDFeInteresse",
  elementoDados: "cteDadosMsg",
  namespace: "http://www.portalfiscal.inf.br/cte",
  versao: "1.00",
};

/** Os três tipos de consulta do distDFeInt. `chave` só existe na NF-e. */
export type ConsultaDistribuicao = { ultNSU: number } | { nsu: number } | { chave: string };

export type PedidoDistribuicao = {
  interessado: Interessado;
  /** UF do interessado (cUFAutor). */
  uf: Uf;
  consulta: ConsultaDistribuicao;
};

export type TipoDocumentoDistribuido =
  | "resumo-nfe"
  | "nfe"
  | "resumo-evento"
  | "evento-nfe"
  | "cte"
  | "evento-cte"
  | "outro";

export type DocumentoDistribuido = {
  nsu: number;
  /** Como veio da SEFAZ, ex.: "procNFe_v4.00.xsd". */
  schema: string;
  tipo: TipoDocumentoDistribuido;
  xml: string;
};

export type RetornoDistribuicao = {
  cStat: number;
  motivo: string;
  dataResposta: string;
  ultNSU: number | null;
  maxNSU: number | null;
  documentos: DocumentoDistribuido[];
};

const nsuParaXml = (nsu: number) => String(nsu).padStart(15, "0");

function validarNsu(nsu: number): number {
  if (!Number.isSafeInteger(nsu) || nsu < 0 || nsu > 999_999_999_999_999) {
    throw new Error(`NSU inválido: ${nsu}`);
  }
  return nsu;
}

export function montarDistDFeInt(
  servico: ServicoDistribuicao,
  ambiente: AmbienteSefaz,
  pedido: PedidoDistribuicao,
): string {
  const doc = documentoDoInteressado(pedido.interessado);
  const c = pedido.consulta;
  let consulta: string;
  if ("ultNSU" in c) {
    consulta = `<distNSU><ultNSU>${nsuParaXml(validarNsu(c.ultNSU))}</ultNSU></distNSU>`;
  } else if ("nsu" in c) {
    consulta = `<consNSU><NSU>${nsuParaXml(validarNsu(c.nsu))}</NSU></consNSU>`;
  } else {
    if (servico.nome !== "NF-e") throw new Error("Consulta por chave só existe na NF-e.");
    if (!/^\d{44}$/.test(c.chave)) throw new Error("Chave de acesso deve ter 44 dígitos.");
    consulta = `<consChNFe><chNFe>${c.chave}</chNFe></consChNFe>`;
  }

  return (
    `<distDFeInt xmlns="${servico.namespace}" versao="${servico.versao}">` +
    `<tpAmb>${ambiente === "producao" ? 1 : 2}</tpAmb>` +
    `<cUFAutor>${CODIGO_UF[pedido.uf]}</cUFAutor>` +
    `<${doc.tipo}>${escaparXml(doc.valor)}</${doc.tipo}>` +
    consulta +
    `</distDFeInt>`
  );
}

/** SOAP 1.2, como no WSDL do Ambiente Nacional. Sem cabeçalho (nfeCabecMsg não é usado aqui). */
export function montarEnvelope(servico: ServicoDistribuicao, distDFeInt: string): string {
  return (
    `<?xml version="1.0" encoding="utf-8"?>` +
    `<soap12:Envelope xmlns:soap12="http://www.w3.org/2003/05/soap-envelope">` +
    `<soap12:Body>` +
    `<${servico.metodo} xmlns="${servico.wsdl}">` +
    `<${servico.elementoDados}>${distDFeInt}</${servico.elementoDados}>` +
    `</${servico.metodo}>` +
    `</soap12:Body>` +
    `</soap12:Envelope>`
  );
}

const nsuTexto = z
  .string()
  .regex(/^\d{1,15}$/)
  .transform(Number);

const retDistDFeIntSchema = z.object({
  tpAmb: z.enum(["1", "2"]),
  cStat: z
    .string()
    .regex(/^\d{3}$/)
    .transform(Number),
  xMotivo: z.string(),
  dhResp: z.string(),
  ultNSU: nsuTexto.optional(),
  maxNSU: nsuTexto.optional(),
  loteDistDFeInt: z
    .object({
      docZip: z.array(
        z.object({
          "#text": z.string().min(1),
          "@NSU": nsuTexto,
          "@schema": z.string().min(1),
        }),
      ),
    })
    .optional(),
});

const TIPO_POR_PREFIXO: [string, TipoDocumentoDistribuido][] = [
  ["resNFe", "resumo-nfe"],
  ["procNFe", "nfe"],
  ["resEvento", "resumo-evento"],
  ["procEventoNFe", "evento-nfe"],
  ["procCTe", "cte"],
  ["procEventoCTe", "evento-cte"],
];

export function tipoPeloSchema(schema: string): TipoDocumentoDistribuido {
  const nome = schema.split("_")[0] ?? "";
  return TIPO_POR_PREFIXO.find(([prefixo]) => nome === prefixo)?.[1] ?? "outro";
}

/** Tira o retDistDFeInt de dentro da resposta SOAP. Falha com o motivo se vier um Fault. */
export function lerResposta(servico: ServicoDistribuicao, corpo: string): RetornoDistribuicao {
  const raiz = leitorXml.parse(corpo) as Record<string, unknown>;
  const corpoSoap = (raiz.Envelope as Record<string, unknown> | undefined)?.Body as
    | Record<string, unknown>
    | undefined;

  const falha = corpoSoap?.Fault as Record<string, unknown> | undefined;
  if (falha) {
    const motivo = JSON.stringify(falha.Reason ?? falha.faultstring ?? "sem motivo");
    throw new DfeError(`${servico.nome}: SOAP Fault: ${mascararDocumentos(motivo.slice(0, 300))}`, {
      servico: servico.nome,
    });
  }

  const resposta = corpoSoap?.[`${servico.metodo}Response`] as Record<string, unknown> | undefined;
  const resultado = resposta?.[`${servico.metodo}Result`] as Record<string, unknown> | undefined;
  const ret = retDistDFeIntSchema.safeParse(resultado?.retDistDFeInt);
  if (!ret.success) {
    throw new DfeError(`${servico.nome}: resposta fora do leiaute retDistDFeInt.`, {
      servico: servico.nome,
      cause: ret.error,
    });
  }

  const r = ret.data;
  return {
    cStat: r.cStat,
    motivo: r.xMotivo,
    dataResposta: r.dhResp,
    ultNSU: r.ultNSU ?? null,
    maxNSU: r.maxNSU ?? null,
    documentos: (r.loteDistDFeInt?.docZip ?? []).map((d) => ({
      nsu: d["@NSU"],
      schema: d["@schema"],
      tipo: tipoPeloSchema(d["@schema"]),
      xml: descompactar(d["#text"]),
    })),
  };
}

export type OpcoesSefaz = {
  transporte: Transporte;
  ambiente: AmbienteSefaz;
  timeoutMs?: number;
};

/** Uma chamada ao serviço. Não interpreta o cStat: isso é do `sincronizarSefaz`. */
export function criarDistribuicao(servico: ServicoDistribuicao, opcoes: OpcoesSefaz) {
  const { transporte, ambiente, timeoutMs = 60_000 } = opcoes;

  return async function consultar(pedido: PedidoDistribuicao): Promise<RetornoDistribuicao> {
    const corpo = montarEnvelope(servico, montarDistDFeInt(servico, ambiente, pedido));
    let resposta: Awaited<ReturnType<Transporte>>;
    try {
      resposta = await transporte({
        url: servico.urls[ambiente],
        metodo: "POST",
        cabecalhos: {
          "Content-Type": `application/soap+xml; charset=utf-8; action="${servico.wsdl}/${servico.metodo}"`,
        },
        corpo,
        timeoutMs,
      });
    } catch (erro) {
      throw new DfeError(`${servico.nome}: falha de rede ou tempo esgotado.`, {
        servico: servico.nome,
        temporario: true,
        cause: erro,
      });
    }

    // SOAP Fault chega com 500; lerResposta extrai o motivo.
    if (resposta.status !== 200 && resposta.status !== 500) {
      throw new DfeError(`${servico.nome}: HTTP ${resposta.status}.`, {
        servico: servico.nome,
        status: resposta.status,
        temporario: resposta.status === 429 || resposta.status >= 500,
      });
    }
    return lerResposta(servico, resposta.corpo);
  };
}

export type ResultadoSincronizacao = {
  /** Último NSU já entregue ao `aoReceberLote`. Guarde: é dele que se continua. */
  ultNSU: number;
  maxNSU: number | null;
  lotes: number;
  documentos: number;
  /** Antes disso, nova consulta por distNSU dá 656. */
  proximaConsultaApos: Date;
};

const UMA_HORA = 60 * 60 * 1000;

/**
 * Percorre a fila de NSU a partir de `ultNSU` até alcançar o maxNSU.
 * Cada lote vai para `aoReceberLote` antes do próximo pedido: grave os documentos e
 * o novo ultNSU juntos (na mesma transação), e uma falha no meio não perde nada.
 */
export async function sincronizarSefaz(
  consultar: (pedido: PedidoDistribuicao) => Promise<RetornoDistribuicao>,
  opcoes: {
    interessado: Interessado;
    uf: Uf;
    ultNSU: number;
    aoReceberLote: (documentos: DocumentoDistribuido[], ultNSU: number) => Promise<void>;
    /** Limite de pedidos nesta rodada; o resto fica para a próxima. */
    maxLotes?: number;
    agora?: () => Date;
  },
): Promise<ResultadoSincronizacao> {
  const { interessado, uf, aoReceberLote, maxLotes = 50, agora = () => new Date() } = opcoes;
  let ultNSU = opcoes.ultNSU;
  let maxNSU: number | null = null;
  let lotes = 0;
  let documentos = 0;

  const fim = (esperar: boolean): ResultadoSincronizacao => ({
    ultNSU,
    maxNSU,
    lotes,
    documentos,
    proximaConsultaApos: new Date(agora().getTime() + (esperar ? UMA_HORA : 0)),
  });

  while (lotes < maxLotes) {
    const r = await consultar({ interessado, uf, consulta: { ultNSU } });
    lotes++;

    if (r.cStat === 656) throw new ConsumoIndevidoError("NF-e/CT-e", r.motivo, r.ultNSU);
    if (r.cStat === 108 || r.cStat === 109) {
      throw new DfeError(`Serviço paralisado (${r.cStat}): ${r.motivo}`, {
        servico: "NF-e/CT-e",
        codigo: String(r.cStat),
        temporario: true,
      });
    }
    if (r.cStat === 137) {
      // Nada novo. O ultNSU devolvido nunca deve fazer o cursor andar para trás.
      ultNSU = Math.max(ultNSU, r.ultNSU ?? 0);
      maxNSU = r.maxNSU ?? maxNSU;
      return fim(true);
    }
    if (r.cStat !== 138) {
      throw new DfeError(`Rejeição ${r.cStat}: ${mascararDocumentos(r.motivo)}`, {
        servico: "NF-e/CT-e",
        codigo: String(r.cStat),
      });
    }

    const novoUlt = r.ultNSU ?? Math.max(ultNSU, ...r.documentos.map((d) => d.nsu));
    await aoReceberLote(r.documentos, novoUlt);
    ultNSU = novoUlt;
    maxNSU = r.maxNSU;
    documentos += r.documentos.length;
    if (maxNSU === null || ultNSU >= maxNSU) return fim(true);
  }
  return fim(false);
}
