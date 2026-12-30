import type { SistemaParcelamento } from "./parcelamento.ts";

/**
 * Filas do pg-boss entre a API (publica) e o worker do ingest (consome). A API não tem o
 * token do Zen: ela só deixa o pedido; o worker faz o trabalho e grava o resultado.
 */

/** Fila: sincronizar um cliente com o Zen (cadastro + notas). */
export const FILA_SYNC_CLIENTE = "sync-cliente";

export type PedidoSyncCliente = {
  /** Linha de `sincronizacoes` que o worker atualiza (criada pela API como "na_fila"). */
  sincronizacaoId: number;
  /** CNPJ/CPF sem máscara. */
  cnpj: string;
  /** AAAA-MM-DD: de quando buscar as notas. */
  desde: string;
  /**
   * Quem pediu: "cadastro" (automático), "botao" (manual) , "abertura" (ao abrir o cliente) ou "agenda" (sincronização do mês).
   * Todas são completas: Zen + Receita.
   */
  origem: "cadastro" | "botao" | "abertura" | "agenda";
};

/**
 * De quando buscar as notas de um cliente novo: 1º de janeiro do ano anterior. Dá o ano
 * corrente inteiro e o anterior (para comparar com o PGDAS-D e calcular a RBA).
 */
export function inicioSyncCliente(hoje: string): string {
  return `${Number(hoje.slice(0, 4)) - 1}-01-01`;
}

/**
 * Fila: mandar ao cliente (WhatsApp) uma guia já gerada no painel, com o PDF junto (não
 * emite de novo: a emissão é cobrada). Hoje só a DCTFWeb ("Mandar pro cliente").
 */
export const FILA_ENVIO_PDF_GUIA = "envio-pdf-guia";

export type PedidoEnvioPdfGuia = {
  cnpj: string;
  tipo: "dctfweb";
  /** AAAA-MM */
  periodo: string;
  /** PDF em base64. */
  pdf: string;
  /** Linha em `guias`, para a marca de enviada no painel. */
  guiaId: number;
  total: number | null;
  /** AAAA-MM-DD */
  vencimento: string | null;
};

/** Fila: enviar a guia do mês de um parcelamento ao cliente (WhatsApp, Digisac). */
export const FILA_ENVIO_GUIA = "envio-guia";
/** Fila agendada (todo dia às 8h): no dia de envio, enfileira um FILA_ENVIO_GUIA por parcelamento. */
export const FILA_AGENDA_ENVIO_GUIAS = "agenda-envio-guias";

export type PedidoEnvioGuia = {
  cnpj: string;
  sistema: SistemaParcelamento;
  numeroParcelamento: number;
  /** AAAA-MM da parcela a enviar. */
  mes: string;
};

/**
 * Fila: emitir as guias do FGTS Digital de um cliente (robô no portal, só no worker: precisa
 * do Chromium e do certificado). A API grava a linha em `fgts_emissoes` ("na_fila") e publica.
 */
export const FILA_FGTS = "fgts-guias";

export type PedidoFgts = {
  /** Linha de `fgts_emissoes` que o worker atualiza. */
  emissaoId: number;
  /** CNPJ sem máscara. */
  cnpj: string;
  /** AAAA-MM */
  competencia: string;
};

/**
 * Guia do mês de um parcelamento da PGFN: o worker local abre o SISPAR numa janela visível,
 * já preenchido, e espera a pessoa resolver o captcha e gerar a guia.
 */
export const FILA_PGFN_PARCELA = "pgfn-parcela";
/** `enviar: false` = só gera a guia, sem mandar ao cliente (sem o campo, envia). */
export type PedidoPgfnParcela = { emissaoId: number; enviar?: boolean };
