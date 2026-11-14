import { z } from "zod";
import { booleanoZen, cnpjZen, dataBr } from "../conversores.ts";

const certidaoSchema = z
  .object({
    Id: z.string(),
    ClientId: z.string(),
    ClientContactName: z.string(),
    ClientContactFederalRegistration: cnpjZen,
    CategoryId: z.string(),
    CategoryDescription: z.string(),
    CategoryOwnerDescription: z.string(),
    Protocol: z.string(),
    /** Em certidões "Manual", as datas são digitadas no Zen e podem não bater com o documento. */
    Dateemission: dataBr,
    Dateexpiration: dataBr,
    Typerequest: z.enum(["Manual", "Automatico"]),
    /**
     * "1": nada consta (certidão negativa). "0": consta algo (positiva, inclusive
     * "positiva com efeitos de negativa"). Confirmado comparando com os PDFs.
     * Quem diz se o cliente está em dia é o Status.
     */
    Situation: z.enum(["0", "1"]),
    /** Só "Regular" visto até agora; fica texto livre para não recusar justamente a irregular. */
    Status: z.string(),
    Filename: z.string(),
    Conferred: z.enum(["0", "1"]).transform((v) => v === "1"),
    Current: booleanoZen,
  })
  .transform((c) => ({
    id: c.Id,
    clienteId: c.ClientId,
    clienteNome: c.ClientContactName,
    cnpj: c.ClientContactFederalRegistration,
    categoriaId: c.CategoryId,
    categoria: c.CategoryDescription,
    esfera: c.CategoryOwnerDescription,
    protocolo: c.Protocol,
    dataEmissao: c.Dateemission,
    dataValidade: c.Dateexpiration,
    tipoSolicitacao: c.Typerequest === "Manual" ? ("manual" as const) : ("automatica" as const),
    situacao: c.Situation === "1" ? ("negativa" as const) : ("positiva" as const),
    status: c.Status,
    arquivoId: c.Filename,
    conferida: c.Conferred,
    vigente: c.Current,
  }));

export const paginaCertidoesSchema = z
  .object({
    pages: z.number().int().nonnegative(),
    certificates: z.array(certidaoSchema),
  })
  .transform((p) => ({ totalPaginas: p.pages, certidoes: p.certificates }));

export type Certidao = z.output<typeof certidaoSchema>;
export type PaginaCertidoes = z.output<typeof paginaCertidoesSchema>;
