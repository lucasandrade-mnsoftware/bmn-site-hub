// Validação de CPF. Mesmo módulo 11 do CNPJ, mas só numérico e com pesos 10..2 e 11..2.
// Os 10 números de dígitos repetidos passam no cálculo e são inválidos por convenção.

const TAMANHO_CPF = 11;
const PESOS_DV1 = [10, 9, 8, 7, 6, 5, 4, 3, 2] as const;
const PESOS_DV2 = [11, ...PESOS_DV1] as const;

/** Remove apenas a máscara (. -). Qualquer outro caractere é mantido para que a validação o rejeite. */
export function limparCpf(valor: string): string {
  return valor.replace(/[.-]/g, "");
}

function calcularDv(base: string, pesos: readonly number[]): number {
  const soma = pesos.reduce((acc, peso, i) => acc + (base.charCodeAt(i) - 48) * peso, 0);
  const resto = soma % 11;
  return resto < 2 ? 0 : 11 - resto;
}

export function validarCpf(valor: string): boolean {
  const cpf = limparCpf(valor);
  if (!/^\d{11}$/.test(cpf) || /^(\d)\1{10}$/.test(cpf)) return false;

  const dv1 = calcularDv(cpf.slice(0, 9), PESOS_DV1);
  const dv2 = calcularDv(cpf.slice(0, 10), PESOS_DV2);
  return cpf.endsWith(`${dv1}${dv2}`);
}

/** Aplica a máscara 000.000.000-00. Se o valor não tiver 11 caracteres, devolve como veio. */
export function formatarCpf(valor: string): string {
  const c = limparCpf(valor);
  if (c.length !== TAMANHO_CPF) return valor;
  return `${c.slice(0, 3)}.${c.slice(3, 6)}.${c.slice(6, 9)}-${c.slice(9, 11)}`;
}
