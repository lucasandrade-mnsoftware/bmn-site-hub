import type { Db } from "@zen/db";
import { limparCnpj, validarCnpj, validarCpf } from "@zen/shared";
import type { FastifyInstance } from "fastify";
import { type FiltroNotas, painelNotas } from "../services/notas.ts";

type Consulta = { modelo: FiltroNotas["modelo"]; mes?: string; cliente?: string };

/** NF-e, NFC-e e CT-e (Q-Drive do Zen), um mês por vez. */
export function rotasNotas(app: FastifyInstance, db: Db) {
  app.get<{ Querystring: Consulta }>(
    "/notas",
    {
      schema: {
        querystring: {
          type: "object",
          properties: {
            modelo: { type: "string", enum: ["nfe", "nfce", "cte"] },
            mes: { type: "string", pattern: "^\\d{4}-(0[1-9]|1[0-2])$" },
            cliente: { type: "string", maxLength: 18 },
          },
          required: ["modelo"],
        },
      },
    },
    async (req, res) => {
      const { modelo, mes } = req.query;
      if (req.query.cliente === undefined) return painelNotas(db, { modelo, mes });

      const cliente = limparCnpj(req.query.cliente);
      if (!validarCnpj(cliente) && !validarCpf(cliente)) {
        return res.code(400).send({ erro: "cliente deve ser um CPF ou CNPJ válido" });
      }
      return painelNotas(db, { modelo, mes, cliente });
    },
  );
}
