/**
 * NFS-e Padrão Nacional: distribuição pelo ADN (Ambiente de Dados Nacional), API REST.
 *
 * Do manual oficial (Manual dos Contribuintes – APIs do ADN, v1.0 de 12/02/2026):
 * - GET /contribuintes/DFe/{NSU}: documentos em que o contribuinte é emitente,
 *   tomador ou intermediário;
 * - GET /contribuintes/NFSe/{ChaveAcesso}/Eventos: eventos de uma NFS-e;
 * - mTLS com certificado ICP-Brasil; um certificado com o mesmo CNPJ raiz serve.
 *
 * Observado por quem já integra (não está no manual). Em 16/11/2026 o probe confirmou
 * em produção cnpjConsulta, lote=true (50 por lote) e o formato do LoteDFe:
 * - desde 03/11/2026 o parâmetro cnpjConsulta (ou cpfConsulta) é obrigatório;
 * - lote=true traz até 50 documentos com NSU maior que o informado;
 * - 200 DOCUMENTOS_LOCALIZADOS, 404 NENHUM_DOCUMENTO_LOCALIZADO, 400 REJEICAO;
 * - CNPJ de outra raiz é aceito se tiver dado procuração ao do certificado.
 *
 * O schema da resposta continua mais solto que os da SEFAZ: Erros e os 400/404 ainda
 * não foram vistos de verdade.
 */
import { setTimeout as esperar } from "node:timers/promises";
import { z } from "zod";
import {
  descompactar,
  documentoDoInteressado,
  type Interessado,
  mascararDocumentos,
} from "./comum.ts";
import { DfeError } from "./erros.ts";
import type { Transporte } from "./transporte.ts";

export type AmbienteAdn = "producao" | "producao-restrita";

export const URL_ADN: Record<AmbienteAdn, string> = {
  producao: "https://adn.nfse.gov.br",
  "producao-restrita": "https://adn.producaorestrita.nfse.gov.br",
};

const SERVICO = "NFS-e";

const documentoAdnSchema = z.object({
  NSU: z.union([z.number().int(), z.string().regex(/^\d+$/).transform(Number)]),
  ChaveAcesso: z.string().nullish(),
  TipoDocumento: z.string(),
  TipoEvento: z.string().nullish(),
  ArquivoXml: z.string().min(1),
  DataHoraGeracao: z.string().nullish(),
});

const erroAdnSchema = z.union([
  z.string(),
  z.object({
    Codigo: z.string().nullish(),
    Descricao: z.string().nullish(),
    Complemento: z.string().nullish(),
  }),
]);

const respostaAdnSchema = z.object({
  StatusProcessamento: z.string(),
  TipoConsulta: z.string().nullish(),
  LoteDFe: z.array(documentoAdnSchema).nullish(),
  Erros: z.array(erroAdnSchema).nullish(),
});

export type DocumentoNfse = {
  nsu: number;
  chave: string | null;
  /** Como veio do ADN (ex.: "NFSE", "EVENTO"). */
  tipoDocumento: string;
  tipoEvento: string | null;
  xml: string;
};

function textoDosErros(erros: z.output<typeof erroAdnSchema>[] | null | undefined): string {
  return (erros ?? [])
    .map((e) =>
      typeof e === "string"
        ? e
        : [e.Codigo, e.Descricao, e.Complemento].filter(Boolean).join(" – "),
    )
    .join(" | ");
}

export type OpcoesAdn = {
  transporte: Transporte;
  ambiente: AmbienteAdn;
  timeoutMs?: number;
};

export function criarDistribuicaoNfse(opcoes: OpcoesAdn) {
  const { transporte, ambiente, timeoutMs = 60_000 } = opcoes;

  /** Documentos com NSU maior que `nsu`. Lista vazia = fim da fila. */
  return async function consultar(interessado: Interessado, nsu: number): Promise<DocumentoNfse[]> {
    if (!Number.isSafeInteger(nsu) || nsu < 0) throw new Error(`NSU inválido: ${nsu}`);
    const doc = documentoDoInteressado(interessado);
    const parametro = doc.tipo === "CNPJ" ? "cnpjConsulta" : "cpfConsulta";
    const url = `${URL_ADN[ambiente]}/contribuintes/DFe/${nsu}?lote=true&${parametro}=${doc.valor}`;

    let resposta: Awaited<ReturnType<Transporte>>;
    try {
      resposta = await transporte({
        url,
        metodo: "GET",
        cabecalhos: { Accept: "application/json" },
        timeoutMs,
      });
    } catch (erro) {
      throw new DfeError(`${SERVICO}: falha de rede ou tempo esgotado.`, {
        servico: SERVICO,
        temporario: true,
        cause: erro,
      });
    }

    if (resposta.status === 429 || resposta.status >= 500) {
      throw new DfeError(`${SERVICO}: HTTP ${resposta.status}.`, {
        servico: SERVICO,
        status: resposta.status,
        temporario: true,
      });
    }

    let json: unknown;
    try {
      json = JSON.parse(resposta.corpo);
    } catch (erro) {
      throw new DfeError(`${SERVICO}: HTTP ${resposta.status} sem JSON.`, {
        servico: SERVICO,
        status: resposta.status,
        cause: erro,
      });
    }

    const lido = respostaAdnSchema.safeParse(json);
    if (!lido.success) {
      throw new DfeError(`${SERVICO}: resposta do ADN fora do formato esperado.`, {
        servico: SERVICO,
        status: resposta.status,
        cause: lido.error,
      });
    }

    const r = lido.data;
    const status = r.StatusProcessamento.toUpperCase();
    if (status === "NENHUM_DOCUMENTO_LOCALIZADO") return [];
    if (status === "REJEICAO" || resposta.status >= 400) {
      const motivo = textoDosErros(r.Erros) || "sem motivo informado";
      const primeiro = r.Erros?.[0];
      throw new DfeError(
        `${SERVICO}: rejeição (HTTP ${resposta.status}): ${mascararDocumentos(motivo)}`,
        {
          servico: SERVICO,
          status: resposta.status,
          codigo: typeof primeiro === "object" ? (primeiro.Codigo ?? undefined) : undefined,
        },
      );
    }

    return (r.LoteDFe ?? []).map((d) => ({
      nsu: d.NSU,
      chave: d.ChaveAcesso ?? null,
      tipoDocumento: d.TipoDocumento,
      tipoEvento: d.TipoEvento ?? null,
      xml: descompactar(d.ArquivoXml),
    }));
  };
}

/**
 * Percorre a fila do ADN a partir de `ultNSU` até não vir mais nada.
 * Mesma ideia da SEFAZ: grave lote e cursor juntos em `aoReceberLote`.
 */
export async function sincronizarNfse(
  consultar: (interessado: Interessado, nsu: number) => Promise<DocumentoNfse[]>,
  opcoes: {
    interessado: Interessado;
    ultNSU: number;
    aoReceberLote: (documentos: DocumentoNfse[], ultNSU: number) => Promise<void>;
    maxLotes?: number;
    /** Pausa entre um lote e o pedido seguinte (o ADN responde 429 se apertar demais). */
    pausaEntreLotesMs?: number;
  },
): Promise<{ ultNSU: number; lotes: number; documentos: number; fimDaFila: boolean }> {
  const { interessado, aoReceberLote, maxLotes = 50, pausaEntreLotesMs = 0 } = opcoes;
  let ultNSU = opcoes.ultNSU;
  let lotes = 0;
  let documentos = 0;

  while (lotes < maxLotes) {
    if (lotes > 0 && pausaEntreLotesMs > 0) await esperar(pausaEntreLotesMs);
    const lote = await consultar(interessado, ultNSU);
    lotes++;
    const maior = Math.max(ultNSU, ...lote.map((d) => d.nsu));
    // Lote vazio, ou que não avança o cursor, é o fim da fila.
    if (lote.length === 0 || maior <= ultNSU) return { ultNSU, lotes, documentos, fimDaFila: true };
    await aoReceberLote(lote, maior);
    ultNSU = maior;
    documentos += lote.length;
  }
  return { ultNSU, lotes, documentos, fimDaFila: false };
}
