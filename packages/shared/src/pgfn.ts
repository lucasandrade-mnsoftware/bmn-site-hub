import type { NaturezaPgfn } from "./contratos.ts";

export const NOME_NATUREZA_PGFN: Record<NaturezaPgfn, string> = {
  simples: "Simples Nacional",
  previdenciario: "Previdenciário",
  demais: "Demais débitos",
  outro: "Outro",
};

/** Situação do parcelamento no mês, pela tabela de prestações do SISPAR. */
export type SituacaoPgfn = "com_pendencias" | "mes_pago" | "mes_a_pagar";

export const NOME_SITUACAO_PGFN: Record<SituacaoPgfn, string> = {
  com_pendencias: "Com pendências",
  mes_pago: "Guia do mês paga",
  mes_a_pagar: "Guia do mês a pagar",
};

/** Uma prestação em atraso (anterior ao mês, com saldo devedor). */
export type PendenciaPgfn = {
  prestacao: string;
  /** dd/mm/aaaa, como no SISPAR. */
  vencimento: string;
  valor: number;
};

/** Linha da tabela "Prestação" do SISPAR, já lida da página. */
export type LinhaPrestacaoPgfn = {
  prestacao: string;
  /** Data Vencimento Prestação, dd/mm/aaaa. */
  vencimento: string;
  /** Valor Sd. Devedor. */
  saldo: number;
  /** A célula Emissão mostra o ✓ (prestação paga). */
  paga: boolean;
};

/** Uma prestação como está na tabela do SISPAR (cópia para o painel). */
export type PrestacaoSispar = {
  prestacao: string;
  /** dd/mm/aaaa */
  vencimento: string;
  /** Valor da prestação na tabela (sem juros). */
  valor: number | null;
  /** Valor Sd. Devedor (0 = paga). */
  saldo: number | null;
  /** Data do pagamento (dd/mm/aaaa), quando a tabela mostra. */
  pagamento: string | null;
};

export type SituacaoPrestacaoPgfn = "paga" | "em_atraso" | "a_pagar";

/** Paga = saldo 0,00 lido; em atraso = venceu antes de `hoje` (AAAA-MM-DD) com saldo; senão a pagar. */
export function situacaoPrestacaoPgfn(p: PrestacaoSispar, hoje: string): SituacaoPrestacaoPgfn {
  if (p.saldo === 0) return "paga";
  const [dd, mm, aaaa] = p.vencimento.split("/");
  return `${aaaa}-${mm}-${dd}` < hoje ? "em_atraso" : "a_pagar";
}

export type AnalisePgfn = {
  situacao: SituacaoPgfn;
  /** A prestação do mês está paga (com ou sem pendências): não emite nem envia. */
  mesPago: boolean;
  pendencias: PendenciaPgfn[];
  /** Prestações ainda não pagas (em atraso, a do mês e as seguintes). */
  restantes: number;
  /** "Valor da Prestação" do quadro de emissão (com juros); o robô preenche depois. */
  valorPrestacao?: number | null;
  /** A tabela inteira, como o robô leu. */
  prestacoes?: PrestacaoSispar[];
  /** "Data da Adesão" do quadro da negociação (dd/mm/aaaa). */
  dataAdesao?: string | null;
};

/** "24.623,80" → 24623.8 (null se não for valor). */
export function lerValorSispar(texto: string): number | null {
  const t = texto.replace(/\s/g, "");
  if (!/^-?[\d.]+,\d{2}$/.test(t)) return null;
  return Number(t.replace(/\./g, "").replace(",", "."));
}

const mesDaData = (dmy: string) => {
  const [, mm, aaaa] = dmy.split("/");
  return `${aaaa}-${mm}`;
};

/**
 * Situação do mês `competencia` (AAAA-MM). Pendência = prestação com vencimento em mês ANTERIOR
 * ao da competência, sem ✓ e com saldo devedor. Pendência manda no status, mesmo com o mês pago.
 * null se a tabela não tem a prestação do mês.
 */
export function analisarPrestacoesPgfn(
  linhas: LinhaPrestacaoPgfn[],
  competencia: string,
): AnalisePgfn | null {
  const doMes = linhas.find((l) => mesDaData(l.vencimento) === competencia);
  if (!doMes) return null;
  const pendencias = linhas
    .filter((l) => mesDaData(l.vencimento) < competencia && !l.paga && l.saldo > 0)
    .map((l) => ({ prestacao: l.prestacao, vencimento: l.vencimento, valor: l.saldo }));
  const mesPago = doMes.paga || doMes.saldo === 0;
  return {
    situacao: pendencias.length > 0 ? "com_pendencias" : mesPago ? "mes_pago" : "mes_a_pagar",
    mesPago,
    pendencias,
    restantes: linhas.filter((l) => !l.paga && l.saldo > 0).length,
  };
}
