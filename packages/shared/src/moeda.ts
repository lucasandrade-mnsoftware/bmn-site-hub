const FORMATADOR_BRL = new Intl.NumberFormat("pt-BR", {
  style: "currency",
  currency: "BRL",
});

const ZERO = FORMATADOR_BRL.format(0);
const ZERO_NEG = FORMATADOR_BRL.format(-0);

export function formatarReais(valor: number): string {
  if (!Number.isFinite(valor)) return "—";

  const valor_formatado = FORMATADOR_BRL.format(valor);
  return valor_formatado === ZERO_NEG ? ZERO : valor_formatado;
}
