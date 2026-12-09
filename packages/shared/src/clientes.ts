/** Regime tributário do cliente (cadastro do painel). */
export const REGIMES = ["mei", "simples", "presumido", "real", "outro"] as const;
export type Regime = (typeof REGIMES)[number];

export const NOME_REGIME: Record<Regime, string> = {
  mei: "MEI",
  simples: "Simples Nacional",
  presumido: "Lucro Presumido",
  real: "Lucro Real",
  outro: "Outro",
};

/**
 * Regime sugerido pelos dados públicos da Receita: MEI e Simples pela opção vigente;
 * senão, a forma de tributação do ano mais recente (vem com atraso: confira).
 */
export function sugerirRegime(dados: {
  mei: boolean;
  simples: boolean;
  formasPorAno: { ano: number; forma: string }[];
}): { regime: Regime | null; motivo: string | null } {
  if (dados.mei) return { regime: "mei", motivo: "Optante pelo MEI na Receita" };
  if (dados.simples) return { regime: "simples", motivo: "Optante pelo Simples na Receita" };
  const ultimo = [...dados.formasPorAno].sort((a, b) => b.ano - a.ano)[0];
  if (!ultimo) return { regime: null, motivo: null };
  const forma = ultimo.forma.toUpperCase();
  const regime: Regime = /PRESUMIDO/.test(forma)
    ? "presumido"
    : /REAL/.test(forma)
      ? "real"
      : "outro";
  return { regime, motivo: `Tributação declarada em ${ultimo.ano}: ${ultimo.forma}` };
}
