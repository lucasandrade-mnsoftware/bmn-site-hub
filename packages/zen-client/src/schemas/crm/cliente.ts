import { z } from "zod";
import { cnpjZen } from "../conversores.ts";

const textoOpcional = z.string().nullable();
const numeroOpcional = z.number().nullable();

export const clienteSchema = z
  .object({
    CodigoCliente: z.string(),
    Nome: z.string(),
    InscricaoFederal: cnpjZen,
    InscricaoEstadual: textoOpcional,
    InscricaoMunicipal: textoOpcional,
    Email: textoOpcional,
    Telefone: textoOpcional,
    Logadouro: textoOpcional,
    Numero: numeroOpcional,
    Complemento: textoOpcional,
    Bairro: textoOpcional,
    Cidade: textoOpcional,
    Estado: textoOpcional,
    Cep: textoOpcional,
    Regime: numeroOpcional,
    Groups: z.array(z.object({ Name: z.string() })),
  })
  .transform((c) => ({
    codigo: c.CodigoCliente,
    nome: c.Nome,
    cnpj: c.InscricaoFederal,
    inscricaoEstadual: c.InscricaoEstadual,
    inscricaoMunicipal: c.InscricaoMunicipal,
    email: c.Email,
    telefone: c.Telefone,
    endereco: {
      logradouro: c.Logadouro,
      numero: c.Numero,
      complemento: c.Complemento,
      bairro: c.Bairro,
      cidade: c.Cidade,
      estado: c.Estado,
      cep: c.Cep,
    },
    regime: c.Regime,
    grupos: c.Groups.map((g) => g.Name),
  }));

export type Cliente = z.output<typeof clienteSchema>;
