import { z } from "zod";
import { booleanoZen, dataIso, decimalBr, documentoZen } from "../conversores.ts";

const textoOpcional = z.string().nullable();

export const nfeSchema = z
  .object({
    Id: z.string(),
    Key: z.string().regex(/^\d{44}$/, "chave de acesso deve ter 44 dígitos"),
    NfeNumber: z.number().int(),
    Serie: z.string(),
    CnjpClient: documentoZen,
    Issuer: z.string(),
    CnjpIssuer: documentoZen,
    Recipient: z.string(),
    CnpjRecipient: documentoZen,
    Value: decimalBr,
    DateEmission: dataIso,
    DateEntry: dataIso.nullable(),
    Canceled: booleanoZen,
    MovementType: z.enum(["Entrada", "Saída", "Saídas"]),
    /** 0 Não confirmada, 1 Confirmada, 2 Desconhecida, 3 Não realizada, 4 Ciência, 99 Em manifestação, 100 Não definido. */
    Manifestacao: z.string(),
    NfeOperationTypeId: textoOpcional,
    NfeOperationTypeName: textoOpcional,
    Observations: textoOpcional,
    File: z.string(),
  })
  .transform((n) => ({
    id: n.Id,
    chave: n.Key,
    numero: n.NfeNumber,
    serie: n.Serie,
    cliente: n.CnjpClient,
    emitente: { nome: n.Issuer, documento: n.CnjpIssuer },
    destinatario: { nome: n.Recipient, documento: n.CnpjRecipient },
    valor: n.Value,
    dataEmissao: n.DateEmission,
    dataEntrada: n.DateEntry,
    cancelada: n.Canceled,
    movimento: n.MovementType === "Entrada" ? ("entrada" as const) : ("saida" as const),
    manifestacao: n.Manifestacao,
    operacao: n.NfeOperationTypeId
      ? { id: n.NfeOperationTypeId, nome: n.NfeOperationTypeName }
      : null,
    observacoes: n.Observations,
    arquivoId: n.File,
  }));

export type Nfe = z.output<typeof nfeSchema>;
