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
    Dateemission: dataBr,
    Dateexpiration: dataBr,
    Typerequest: z.string(),
    Situation: z.string(),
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
    tipoSolicitacao: c.Typerequest,
    situacao: c.Situation,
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
