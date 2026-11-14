import { z } from "zod";
import {
  booleanoZen,
  dataIso,
  decimalBr,
  documentoOpcionalZen,
  documentoZen,
} from "../conversores.ts";

/** Campos que NF-e, NFC-e e CT-e têm em comum na resposta do Q-Drive. */
export const documentoBaseSchema = z.object({
  Id: z.string(),
  Key: z.string().regex(/^\d{44}$/, "chave de acesso deve ter 44 dígitos"),
  CnjpClient: documentoZen,
  Issuer: z.string(),
  CnjpIssuer: documentoZen,
  Recipient: z.string().nullable(),
  CnpjRecipient: documentoOpcionalZen,
  Value: decimalBr,
  DateEmission: dataIso,
  DateEntry: dataIso.nullable(),
  Canceled: booleanoZen,
  MovementType: z.enum(["Entrada", "Saída", "Saídas"]),
  /** null (ou "") quando a nota foi cancelada sem o evento de cancelamento: não há XML para baixar. */
  File: z.string().nullable(),
});

/**
 * Converte os campos comuns. Série e número saem da chave de acesso, que tem o mesmo
 * formato nos três modelos: UF(2) AAMM(4) CNPJ(14) modelo(2) série(3) número(9) ...
 */
export function mapearDocumento(d: z.output<typeof documentoBaseSchema>) {
  return {
    id: d.Id,
    chave: d.Key,
    serie: Number(d.Key.slice(22, 25)),
    numero: Number(d.Key.slice(25, 34)),
    cliente: d.CnjpClient,
    emitente: { nome: d.Issuer, documento: d.CnjpIssuer },
    destinatario: { nome: d.Recipient || null, documento: d.CnpjRecipient },
    valor: d.Value,
    dataEmissao: d.DateEmission,
    dataEntrada: d.DateEntry,
    cancelada: d.Canceled,
    movimento: d.MovementType === "Entrada" ? ("entrada" as const) : ("saida" as const),
    arquivoId: d.File || null,
  };
}
