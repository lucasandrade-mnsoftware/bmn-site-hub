import type { Db } from "@zen/db";
import { limparCnpj, validarCnpj, validarCpf } from "@zen/shared";
import type { FastifyInstance } from "fastify";
import { listarNfse } from "../services/nfse.ts";

export function rotasNfse(app: FastifyInstance, db: Db) {
  app.get<{ Querystring: { cliente?: string } }>(
    "/nfse",
    {
      schema: {
        querystring: {
          type: "object",
          properties: { cliente: { type: "string", maxLength: 18 } },
        },
      },
    },
    async (req, res) => {
      if (req.query.cliente === undefined) return listarNfse(db);

      // limparCnpj tira . / -, o que também serve para a máscara do CPF.
      const cliente = limparCnpj(req.query.cliente);
      if (!validarCnpj(cliente) && !validarCpf(cliente)) {
        return res.code(400).send({ erro: "cliente deve ser um CPF ou CNPJ válido" });
      }
      return listarNfse(db, { cliente });
    },
  );
}
