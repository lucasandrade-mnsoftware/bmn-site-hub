import { limparCnpj, validarCnpj } from "@zen/shared";
import { z } from "zod";

/** "True" | "False" -> boolean. Qualquer outro valor dá erro. */
export const booleanoZen = z.stringbool({
  truthy: ["True"],
  falsy: ["False"],
  case: "sensitive",
});

/** "14/07/2026" -> "2026-07-14". Rejeita datas impossiveis como 30/02/2026 */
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
