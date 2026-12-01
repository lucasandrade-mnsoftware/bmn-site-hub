import { z } from "zod";
import {
  booleanoZen,
  dataIso,
  documentoOpcionalZen,
  documentoZen,
  valorZen,
} from "../conversores.ts";

/**
 * NFS-e do Q-Drive (POST nfse/filter). Formato confirmado pelo probe em 01/12/2026:
 * - `Type` é do ponto de vista do CLIENTE consultado (1 prestou, 0 tomou), ao contrário
 *   do `Type` da NF-e; por isso a consulta é feita um cliente por vez.
 * - Não há chave de acesso: o registro é identificado pelo `Id` do Zen.
 * - `LiquidValue` vem em float (1040.4000244140625): arredondado para centavos.
 * - `PdfDanfseFileId` veio sempre null; os dois XMLs vieram sempre.
 */
export const nfseSchema = z
  .object({
    Id: z.string().min(1),
    /** Número da nota (1 a 13 dígitos no probe). */
    Code: z.string().regex(/^\d+$/, "número da NFS-e deve ter só dígitos"),
    ProviderName: z.string(),
    ProviderCPFCNPJ: documentoZen,
    TakerName: z.string().nullable(),
    TakerCPFCNPJ: documentoOpcionalZen,
    EmissionDate: dataIso,
    CompetenceDate: dataIso,
    LiquidValue: valorZen,
    CityHall: z.string().nullable(),
    XmlStandardFileId: z.string().nullable(),
    XmlOriginalFileId: z.string().nullable(),
    PdfDanfseFileId: z.string().nullable(),
    Canceled: booleanoZen,
    /** 1 = o cliente prestou o serviço (saída); 0 = tomou (entrada). */
    Type: z.union([z.literal(0), z.literal(1)]),
  })
  .transform((n) => ({
    id: n.Id,
    numero: n.Code,
    papel: n.Type === 1 ? ("prestador" as const) : ("tomador" as const),
    prestador: { nome: n.ProviderName.trim(), documento: n.ProviderCPFCNPJ },
    tomador: { nome: n.TakerName?.trim() || null, documento: n.TakerCPFCNPJ },
    dataEmissao: n.EmissionDate,
    competencia: n.CompetenceDate,
    valorLiquido: n.LiquidValue,
    municipio: n.CityHall?.trim() || null,
    xmlPadraoId: n.XmlStandardFileId || null,
    xmlOriginalId: n.XmlOriginalFileId || null,
    pdfId: n.PdfDanfseFileId || null,
    cancelada: n.Canceled,
  }));

export type NfseZen = z.output<typeof nfseSchema>;
