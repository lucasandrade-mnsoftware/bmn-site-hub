/**
 * Mês do DAS-MEI pela tentativa de gerar a guia (o PGMEI não informa pagamento):
 * veio DAS = em aberto; não veio e a Receita disse "não optante" = fora do SIMEI no mês
 * (não aparece); não veio por outro motivo = pago.
 */
export type SituacaoMesMei = "pago" | "aberto" | "nao_optante";

export function situacaoMesMei(veioDas: boolean, mensagens: string[]): SituacaoMesMei {
  if (veioDas) return "aberto";
  return mensagens.some((m) => /n[ãa]o\s+optante/i.test(m)) ? "nao_optante" : "pago";
}

/** Os `n` meses antes do mês de `hoje` (AAAA-MM-DD), do mais recente ao mais antigo. */
export function mesesAnteriores(hoje: string, n = 12): string[] {
  let [a, m] = hoje.split("-").map(Number) as [number, number];
  const r: string[] = [];
  for (let i = 0; i < n; i++) {
    m--;
    if (m === 0) {
      m = 12;
      a--;
    }
    r.push(`${a}-${String(m).padStart(2, "0")}`);
  }
  return r;
}

/** Limite de meses num intervalo de downloads (cada mês é uma consulta ou emissão). */
export const MAX_MESES_INTERVALO = 24;

/**
 * Meses de `de` até `ate` (AAAA-MM), em ordem crescente; aceita os dois invertidos.
 * Corta em `MAX_MESES_INTERVALO`.
 */
export function intervaloMeses(de: string, ate: string): string[] {
  const [ini, fim] = de <= ate ? [de, ate] : [ate, de];
  let [a, m] = ini.split("-").map(Number) as [number, number];
  const r: string[] = [];
  for (let p = ini; p <= fim && r.length < MAX_MESES_INTERVALO; ) {
    r.push(p);
    m++;
    if (m === 13) {
      m = 1;
      a++;
    }
    p = `${a}-${String(m).padStart(2, "0")}`;
  }
  return r;
}
