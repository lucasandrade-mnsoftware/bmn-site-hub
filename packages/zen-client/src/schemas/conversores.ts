import { limparCnpj, limparCpf, validarCnpj, validarCpf } from "@zen/shared";
import { z } from "zod";

/** "True" | "False" -> boolean. Qualquer outro valor dá erro. */
export const booleanoZen = z.stringbool({
  truthy: ["True"],
  falsy: ["False"],
  case: "sensitive",
});

/** "14/07/2026" -> "2026-07-14". Rejeita datas impossíveis, como 30/02/2026. */
export const dataBr = z
  .string()
  .regex(/^\d{2}\/\d{2}\/\d{4}$/)
  .transform((s) => `${s.slice(6)}-${s.slice(3, 5)}-${s.slice(0, 2)}`)
  .pipe(z.iso.date());

/** "1.234,56" -> 1234.56 */
export const decimalBr = z
  .string()
  .regex(/^-?\d{1,3}(\.\d{3})*(,\d+)?$|^-?\d+(,\d+)?$/)
  .transform((s) => Number(s.replaceAll(".", "").replace(",", ".")));

/** CNPJ com ou sem máscara → 14 caracteres limpos, validado pelo dígito verificador. */
export const cnpjZen = z
  .string()
  .transform(limparCnpj)
  .refine(validarCnpj, { message: "CNPJ inválido" });

/** CPF (11 dígitos) ou CNPJ (14), com ou sem máscara → só os caracteres, validado. */
export const documentoZen = z
  .string()
  .refine((s) => validarCpf(s) || validarCnpj(s), { message: "CPF ou CNPJ inválido" })
  .transform((s) => (validarCpf(s) ? limparCpf(s) : limparCnpj(s)));

/** CPF ou CNPJ que pode faltar (consumidor não identificado, destinatário estrangeiro): "" ou null → null. */
export const documentoOpcionalZen = z.union([
  documentoZen,
  z.literal("").transform(() => null),
  z.null(),
]);

/** "2022-05-02" → "2022-05-02". Só valida; rejeita datas impossíveis, como 2022-02-30. */
export const dataIso = z.iso.date();

/**
 * Valor numérico em reais, arredondado para centavos.
 * O Zen guarda alguns valores em float32 (1040.40 chega como 1040.4000244140625).
 * Acima de R$ 131.071,99 o float32 já não guarda os centavos, e o arredondamento pode errar 1 centavo.
 */
export const valorZen = z.number().transform((v) => Math.round(v * 100) / 100);

/** "2022-01-31" → "31/01/2022", o formato de data que as consultas do Q-Drive esperam. */
export function dataParaZen(iso: string): string {
  const data = z.iso.date().parse(iso);
  return `${data.slice(8, 10)}/${data.slice(5, 7)}/${data.slice(0, 4)}`;
}
