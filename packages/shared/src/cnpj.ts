// Validação de CNPJ numérico e alfanumérico (IN RFB 2.229/2024).
// Regras conferidas com o código oficial do Serpro (cnpj-alfanumerico.zip):
// valor de cada caractere = código ASCII − 48; módulo 11; minúsculas e
// caracteres fora da máscara (. / -) são rejeitados.

const TAMANHO_CNPJ = 14;
const PESOS_DV1 = [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2] as const;
const PESOS_DV2 = [6, ...PESOS_DV1] as const;
const CNPJ_ZERADO = "00000000000000";

/** Remove apenas a máscara (. / -). Qualquer outro caractere é mantido para que a validação o rejeite. */
export function limparCnpj(valor: string): string {
  return valor.replace(/[./-]/g, "");
}

function calcularDv(base: string, pesos: readonly number[]): number {
  const soma = pesos.reduce((acc, peso, i) => acc + (base.charCodeAt(i) - 48) * peso, 0);
  const resto = soma % 11;
  return resto < 2 ? 0 : 11 - resto;
}

export function validarCnpj(valor: string): boolean {
  const cnpj = limparCnpj(valor);
  if (!/^[0-9A-Z]{12}[0-9]{2}$/.test(cnpj) || cnpj === CNPJ_ZERADO) return false;

  const dv1 = calcularDv(cnpj.slice(0, 12), PESOS_DV1);
  const dv2 = calcularDv(cnpj.slice(0, 13), PESOS_DV2);
  return cnpj.endsWith(`${dv1}${dv2}`);
}

/** Aplica a máscara 00.000.000/0000-00. Se o valor não tiver 14 caracteres, devolve como veio. */
export function formatarCnpj(valor: string): string {
  const c = limparCnpj(valor);
  if (c.length !== TAMANHO_CNPJ) return valor;
  return `${c.slice(0, 2)}.${c.slice(2, 5)}.${c.slice(5, 8)}/${c.slice(8, 12)}-${c.slice(12)}`;
}
