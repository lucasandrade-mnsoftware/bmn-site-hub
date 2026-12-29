/**
 * Parcelamentos do Simples Nacional e do MEI que o Integra Contador (SERPRO) expõe.
 * Os códigos são o idSistema da API. Parcelamentos da PGFN e os da Receita fora do
 * Simples não estão no catálogo (ver docs/apis-oficiais.md).
 */

export const SISTEMAS_PARCELAMENTO = [
  "PARCSN",
  "PARCSN-ESP",
  "PERTSN",
  "RELPSN",
  "PARCMEI",
  "PARCMEI-ESP",
  "PERTMEI",
  "RELPMEI",
] as const;

export type SistemaParcelamento = (typeof SISTEMAS_PARCELAMENTO)[number];

export const NOME_SISTEMA_PARCELAMENTO: Record<SistemaParcelamento, string> = {
  PARCSN: "Simples Nacional",
  "PARCSN-ESP": "Simples Nacional – especial",
  PERTSN: "PERT – Simples Nacional",
  RELPSN: "RELP – Simples Nacional",
  PARCMEI: "MEI",
  "PARCMEI-ESP": "MEI – especial",
  PERTMEI: "PERT – MEI",
  RELPMEI: "RELP – MEI",
};

export function ehSistemaParcelamento(valor: string): valor is SistemaParcelamento {
  return (SISTEMAS_PARCELAMENTO as readonly string[]).includes(valor);
}

/** Grupo da modalidade: as quatro *MEI são do MEI; as outras quatro, do Simples Nacional. */
export type GrupoParcelamento = "simples" | "mei";

export function grupoParcelamento(sistema: SistemaParcelamento): GrupoParcelamento {
  return sistema.includes("MEI") ? "mei" : "simples";
}

export const SISTEMAS_POR_GRUPO: Record<GrupoParcelamento, SistemaParcelamento[]> = {
  simples: SISTEMAS_PARCELAMENTO.filter((s) => grupoParcelamento(s) === "simples"),
  mei: SISTEMAS_PARCELAMENTO.filter((s) => grupoParcelamento(s) === "mei"),
};

/** Tipo da guia (tabela `guias`) de uma parcela desta modalidade. */
export function tipoGuiaParcelamento(
  sistema: SistemaParcelamento,
): "parcelamento_simples" | "parcelamento_mei" {
  return grupoParcelamento(sistema) === "mei" ? "parcelamento_mei" : "parcelamento_simples";
}

/**
 * Se o parcelamento ainda está em curso, pela situação que a Receita informa.
 *
 * A documentação não lista as situações possíveis. No trial apareceram "Em parcelamento",
 * "Encerrado a Pedido do Contribuinte", "Encerrado Pedido do Contribuinte" e
 * "Encerrado por Rescisão". Por isso a regra é "não está encerrado": uma situação nova
 * aparece como ativa (com o texto dela) em vez de sumir da lista de ativos.
 */
export function parcelamentoAtivo(situacao: string): boolean {
  // "Não validado – primeira parcela não paga": o pedido nunca valeu, conta como encerrado.
  return !/^\s*(encerrad|n[ãa]o validad)/i.test(situacao);
}
