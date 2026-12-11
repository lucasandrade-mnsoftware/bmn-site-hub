/** Regras da DCTFWeb comuns à api, ao ingest e ao web. */

/** Aviso gravado quando a declaração mais recente do mês está "Em Andamento" na Receita. */
export const AVISO_DCTFWEB_EM_ANDAMENTO =
  "Em andamento: a declaração mais recente do mês ainda não foi transmitida (se for uma retificadora, a original pode já ter sido).";

/** Aviso gravado quando a Receita nega acesso por falta de procuração no e-CAC. */
export const AVISO_DCTFWEB_SEM_PROCURACAO =
  "Sem procuração: o cliente não autorizou a BMN no e-CAC para a DCTFWeb (ou a procuração não cobre esse serviço).";

/** Texto cru da Receita para falta de procuração (meses gravados antes do aviso padrão). */
const SEM_PROCURACAO_CRU = /ICGERENCIADOR-022|procura[cç][aã]o autorizada/i;

export type SituacaoMesDctfweb = "declarada" | "em_andamento" | "sem_procuracao" | "sem_recibo";

/** Situação de um mês a partir do que foi gravado (há recibo? qual aviso?). */
export function situacaoMesDctfweb(declarada: boolean, aviso: string | null): SituacaoMesDctfweb {
  if (declarada) return "declarada";
  if (aviso === AVISO_DCTFWEB_EM_ANDAMENTO) return "em_andamento";
  if (aviso === AVISO_DCTFWEB_SEM_PROCURACAO || (aviso && SEM_PROCURACAO_CRU.test(aviso))) {
    return "sem_procuracao";
  }
  return "sem_recibo";
}
