import type { Db } from "@zen/db";
import { type ClienteIntegra, gerarDasMei } from "@zen/dfe-client";
import { limparCnpj, validarCnpj } from "@zen/shared";
import type { FastifyInstance } from "fastify";
import { clienteMei, listarMei, meiDoCliente, registrarDasMei } from "../services/mei.ts";
import { enviarPdf, erro, INTEGRA_NAO_CONFIGURADO, responderErroIntegra } from "./erros-integra.ts";

const PERIODO = "^\\d{4}-(0[1-9]|1[0-2])$";

const paramsCliente = {
  type: "object",
  properties: { cnpj: { type: "string", maxLength: 18 } },
  required: ["cnpj"],
} as const;

/**
 * Guias do MEI (DAS-MEI, PGMEI). Os GET leem o banco; o POST gera o DAS no Integra na hora
 * (cobrado), só para cliente com regime MEI no cadastro, e registra a guia gerada.
 */
export function rotasMei(app: FastifyInstance, db: Db, integra?: ClienteIntegra) {
  app.get("/mei", async () => listarMei(db));

  app.get<{ Params: { cnpj: string } }>(
    "/mei/:cnpj",
    { schema: { params: paramsCliente } },
    async (req, res) => {
      const cnpj = limparCnpj(req.params.cnpj);
      if (!validarCnpj(cnpj)) return erro(res, 400, { erro: "CNPJ inválido." });
      const r = await meiDoCliente(db, cnpj);
      return r ?? erro(res, 404, { erro: "Cliente não encontrado." });
    },
  );

  // POST porque cada emissão é cobrada: não pode ser disparada por prefetch ou robô.
  app.post<{ Params: { cnpj: string }; Body: { periodo: string } }>(
    "/mei/:cnpj/das",
    {
      schema: {
        params: paramsCliente,
        body: {
          type: "object",
          properties: { periodo: { type: "string", pattern: PERIODO } },
          required: ["periodo"],
          additionalProperties: false,
        },
      },
    },
    async (req, res) => {
      if (!integra) return erro(res, 503, INTEGRA_NAO_CONFIGURADO);
      const cnpj = limparCnpj(req.params.cnpj);
      if (!validarCnpj(cnpj)) return erro(res, 400, { erro: "CNPJ inválido." });
      const c = await clienteMei(db, cnpj);
      if (!c) return erro(res, 404, { erro: "Cliente não encontrado." });
      if (c.regime !== "mei") {
        return erro(res, 422, { erro: "O regime deste cliente no cadastro não é MEI." });
      }
      try {
        const { das, avisos } = await gerarDasMei(integra, cnpj, req.body.periodo);
        if (!das) {
          return erro(res, 422, {
            erro: avisos.map((a) => a.texto).join(" ") || "A Receita não emitiu o DAS deste mês.",
          });
        }
        await registrarDasMei(db, cnpj, req.body.periodo, das, req.usuario?.id ?? null);
        return enviarPdf(res, `das-mei-${cnpj}-${req.body.periodo}.pdf`, das.pdf);
      } catch (e) {
        return responderErroIntegra(res, e);
      }
    },
  );
}
