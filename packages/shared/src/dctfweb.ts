/** Regras da DCTFWeb comuns à api, ao ingest e ao web. */

/** Aviso gravado quando a declaração mais recente do mês está "Em Andamento" na Receita. */
export const AVISO_DCTFWEB_EM_ANDAMENTO =
  "Em andamento: a declaração mais recente do mês ainda não foi transmitida (se for uma retificadora, a original pode já ter sido).";

/** Situação de um mês a partir do que foi gravado (há recibo? qual aviso?). */
export function situacaoMesDctfweb(
  declarada: boolean,
  aviso: string | null,
): "declarada" | "em_andamento" | "sem_recibo" {
  if (declarada) return "declarada";
  return aviso === AVISO_DCTFWEB_EM_ANDAMENTO ? "em_andamento" : "sem_recibo";
}
