import type { Db } from "@zen/db";
import { limparCnpj, type NovoCertificado, validarCnpj, validarCpf } from "@zen/shared";
import type { FastifyInstance } from "fastify";
import {
  CertificadoInvalido,
  CertificadoRepetido,
  listarCertificados,
  salvarCertificado,
} from "../services/certificados.ts";
import { obterCliente } from "../services/clientes.ts";
import { type Cofre, CofreIndisponivel } from "../services/cofre.ts";

/**
 * Certificados digitais. O upload exige o cofre (Infisical): sem ele, 503. A lista só
 * mostra metadados; o .pfx e a senha nunca saem cifrados nem em claro por aqui.
 */
export function rotasCertificados(app: FastifyInstance, db: Db, cofre?: Cofre) {
  app.get<{ Querystring: { cliente?: string } }>(
    "/certificados",
    {
      schema: {
        querystring: {
          type: "object",
          properties: { cliente: { type: "string", maxLength: 18 } },
          additionalProperties: false,
        },
      },
    },
    async (req) => {
      const c = req.query.cliente ? limparCnpj(req.query.cliente) : undefined;
      return listarCertificados(db, c);
    },
  );

  app.post<{ Body: NovoCertificado }>(
    "/certificados",
    {
      // Um .pfx A1 tem poucos KB; o limite evita abuso.
      bodyLimit: 256 * 1024,
      schema: {
        body: {
          type: "object",
          properties: {
            pfxBase64: { type: "string", minLength: 100, maxLength: 200_000 },
            senha: { type: "string", minLength: 1, maxLength: 200 },
            cliente: { type: ["string", "null"], maxLength: 18 },
          },
          required: ["pfxBase64", "senha"],
          additionalProperties: false,
        },
      },
    },
    async (req, res) => {
      if (!req.usuario) return res.code(401).send({ erro: "Faça login para continuar." });
      if (!cofre) {
        return res.code(503).send({ erro: "Cofre (Infisical) não configurado: INFISICAL_*." });
      }
      // Certificado do escritório: só administradores.
      if (!req.body.cliente && !req.usuario.admin) {
        return res
          .code(403)
          .send({ erro: "Só administradores alteram o certificado do escritório." });
      }
      let cliente: string | null = null;
      if (req.body.cliente) {
        cliente = limparCnpj(req.body.cliente);
        if (!validarCnpj(cliente) && !validarCpf(cliente)) {
          return res.code(400).send({ erro: "CPF/CNPJ inválido." });
        }
        if (!(await obterCliente(db, cliente))) {
          return res.code(404).send({ erro: "Cliente não encontrado." });
        }
      }
      try {
        const id = await salvarCertificado(db, cofre, {
          pfx: Buffer.from(req.body.pfxBase64, "base64"),
          senha: req.body.senha,
          cliente,
          usuarioId: req.usuario.id,
        });
        const salvo = (await listarCertificados(db)).find((c) => c.id === id);
        return res.code(201).send(salvo);
      } catch (e) {
        if (e instanceof CertificadoInvalido) return res.code(400).send({ erro: e.message });
        if (e instanceof CertificadoRepetido) return res.code(409).send({ erro: e.message });
        if (e instanceof CofreIndisponivel) return res.code(503).send({ erro: e.message });
        throw e;
      }
    },
  );
}
