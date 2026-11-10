import { z } from "zod";
import { documentoBaseSchema, mapearDocumento } from "./documento.ts";

const uf = z.string().regex(/^[A-Z]{2}$/, "UF deve ser a sigla, como SP");

export const cteSchema = documentoBaseSchema
  .extend({
    UfBegin: uf,
    UfEnd: uf,
    Plates: z.string(),
    /** tpCTe (não documentado; confirmar no probe): 0 normal, 1 complemento de valores, 2 anulação, 3 substituto. */
    Finality: z.enum(["0", "1", "2", "3"]),
  })
  .transform((c) => ({
    ...mapearDocumento(c),
    ufInicio: c.UfBegin,
    ufFim: c.UfEnd,
    placas: c.Plates || null,
    finalidade: c.Finality,
  }));

export type Cte = z.output<typeof cteSchema>;
