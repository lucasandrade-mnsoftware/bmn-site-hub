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

/**
 * Sistemas de origem dos débitos da DCTFWeb (`idsSistemaOrigem` do GERARGUIA31; tabela
 * "Dados de domínio" do Integra-DCTFWeb). A guia pode sair só com as receitas de uma ou
 * mais origens; sem nenhuma, sai com tudo.
 */
export const ORIGENS_DCTFWEB = {
  1: { nome: "eSocial", dica: "Folha: previdenciário (INSS) e IRRF sobre salários" },
  5: { nome: "Sero", dica: "Aferição de obras de construção civil" },
  6: { nome: "Reinf CP", dica: "Previdenciário fora da folha (CPRB, retenção de 11%)" },
  7: { nome: "Reinf RET", dica: "Retenções: CSRF (PIS/COFINS/CSLL) e IRRF sobre serviços" },
  8: { nome: "MIT", dica: "Demais tributos (IRPJ, CSLL, PIS, COFINS)" },
} as const;

export type OrigemDctfweb = keyof typeof ORIGENS_DCTFWEB;

export const CODIGOS_ORIGEM_DCTFWEB = Object.keys(ORIGENS_DCTFWEB).map(Number) as OrigemDctfweb[];

/** Saldo a pagar de cada origem; "outros" = códigos de receita que não sabemos classificar. */
export type SaldoPorOrigemDctfweb = Partial<Record<`${OrigemDctfweb}` | "outros", number>>;

// Códigos de receita (4 primeiros dígitos) cuja origem não se deduz pela descrição.
const RECEITAS_REINF_CP = new Set(["2985", "2991", "1162", "1150"]); // CPRB e retenção de 11%
const IRRF_ESOCIAL = new Set(["0561", "0588", "3533", "3562", "1889"]); // IRRF do trabalho

/**
 * Origem de um débito do relatório da declaração completa, pelo código de receita (o relatório
 * não traz a origem). null quando não dá para saber: o valor vai para "outros", sem chute.
 * - Reinf CP: CPRB (2985, 2991) e retenção de 11% (1162, 1150);
 * - eSocial: demais "CP ..." (patronal, segurados, terceiros, GILRAT) e o IRRF do trabalho;
 * - Reinf RET: demais IRRF e as retenções ("RET ..."), como CSRF e IRRF sobre serviços;
 * - MIT: IRPJ, CSLL, PIS, COFINS, IPI, IOF, CIDE.
 */
export function origemDaReceitaDctfweb(codigo: string, descricao: string): OrigemDctfweb | null {
  const cod = codigo.slice(0, 4);
  const d = descricao.toUpperCase();
  if (RECEITAS_REINF_CP.has(cod)) return 6;
  if (d.startsWith("CP ")) return 1;
  if (d.startsWith("IRRF")) return IRRF_ESOCIAL.has(cod) ? 1 : 7;
  if (IRRF_ESOCIAL.has(cod)) return 1;
  if (d.startsWith("RET ") || /RETID|CSRF/.test(d)) return 7;
  if (/^(IRPJ|CSLL|PIS|COFINS|IPI|IOF|CIDE)\b/.test(d)) return 8;
  return null;
}

/** Soma o saldo a pagar dos débitos por origem (só as que têm valor). */
export function saldoPorOrigemDctfweb(
  debitos: { codigo: string; descricao: string; saldo: number }[],
): SaldoPorOrigemDctfweb {
  const r: SaldoPorOrigemDctfweb = {};
  for (const x of debitos) {
    const o = origemDaReceitaDctfweb(x.codigo, x.descricao);
    const k = o === null ? "outros" : (String(o) as `${OrigemDctfweb}`);
    r[k] = Math.round(((r[k] ?? 0) + x.saldo) * 100) / 100;
  }
  return r;
}

/**
 * Pagamento (PAGTOWEB) é da guia da DCTFWeb? Receita 1410 ou 4444 com algum desmembramento que
 * não seja a multa por atraso (5440, MAED). Confirmado em produção (23/12/2026): 1410 é a guia
 * paga, com divisão em CP (1082, 1099...); 4444 com 5440 é a MAED.
 */
export function ehPagamentoDctfweb(
  codigoReceita: string | null,
  desmembramentos: { receitaPrincipal?: { codigo?: string | null } | null }[],
): boolean {
  if (codigoReceita !== "1410" && codigoReceita !== "4444") return false;
  return desmembramentos.some(
    (d) => d.receitaPrincipal?.codigo && d.receitaPrincipal.codigo !== "5440",
  );
}
