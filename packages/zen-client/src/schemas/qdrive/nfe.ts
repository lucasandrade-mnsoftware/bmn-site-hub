import { z } from "zod";
import { documentoBaseSchema, mapearDocumento } from "./documento.ts";

const textoOpcional = z.string().nullable();

export const nfeSchema = documentoBaseSchema
  .extend({
    /** 0 Não confirmada, 1 Confirmada, 2 Desconhecida, 3 Não realizada, 4 Ciência, 99 Em manifestação, 100 Não definido. */
    Manifestacao: z.string(),
    NfeOperationTypeId: textoOpcional,
    NfeOperationTypeName: textoOpcional,
    Observations: textoOpcional,
  })
  .transform((n) => ({
    ...mapearDocumento(n),
    manifestacao: n.Manifestacao,
    operacao: n.NfeOperationTypeId
      ? { id: n.NfeOperationTypeId, nome: n.NfeOperationTypeName }
      : null,
    observacoes: n.Observations,
  }));

export type Nfe = z.output<typeof nfeSchema>;
