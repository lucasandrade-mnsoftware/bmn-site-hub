import type { Db } from "@zen/db";
import { limparCnpj, validarCnpj, validarCpf } from "@zen/shared";
import type { FastifyInstance } from "fastify";
import { painelNfse } from "../services/nfse.ts";

/** NFS-e (Q-Drive do Zen), um mês por vez. */
export function rotasNfse(app: FastifyInstance, db: Db) {
  app.get<{ Querystring: { mes?: string; cliente?: string } }>(
    "/nfse",
    {
      schema: {
        querystring: {
          type: "object",
          properties: {
            mes: { type: "string", pattern: "^\\d{4}-(0[1-9]|1[0-2])$" },
            cliente: { type: "string", maxLength: 18 },
          },
        },
      },
    },
    async (req, res) => {
      const { mes } = req.query;
      if (req.query.cliente === undefined) return painelNfse(db, { mes });

      // limparCnpj tira . / -, o que também serve para a máscara do CPF.
      const cliente = limparCnpj(req.query.cliente);
      if (!validarCnpj(cliente) && !validarCpf(cliente)) {
        return res.code(400).send({ erro: "cliente deve ser um CPF ou CNPJ válido" });
      }
      return painelNfse(db, { mes, cliente });
    },
  );
}
