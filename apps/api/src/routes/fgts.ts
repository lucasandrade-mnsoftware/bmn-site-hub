import { type Db, guias, lerPdfGuia } from "@zen/db";
import { limparCnpj, validarCnpj } from "@zen/shared";
import { eq } from "drizzle-orm";
import type { FastifyInstance } from "fastify";
import {
  cancelarEmissaoFgts,
  clienteFgts,
  criarEmissao,
  emissaoEmAndamento,
  fgtsDoCliente,
  listarFgts,
  marcarEmissaoFalhou,
} from "../services/fgts.ts";
import type { FilaFgts } from "../services/fila.ts";
import { enviarPdf, erro } from "./erros-integra.ts";

const PERIODO = "^\\d{4}-(0[1-9]|1[0-2])$";

const paramsCliente = {
  type: "object",
  properties: { cnpj: { type: "string", maxLength: 18 } },
  required: ["cnpj"],
} as const;

/**
 * FGTS Digital. Não há API: a emissão é um robô no portal que roda no worker. A API só grava
 * o pedido e publica na fila; o painel acompanha e baixa o PDF guardado depois.
 */
export function rotasFgts(app: FastifyInstance, db: Db, fila?: FilaFgts) {
  app.get("/fgts", async () => listarFgts(db));

  app.get<{ Params: { cnpj: string } }>(
    "/fgts/:cnpj",
    { schema: { params: paramsCliente } },
    async (req, res) => {
      const cnpj = limparCnpj(req.params.cnpj);
      if (!validarCnpj(cnpj)) return erro(res, 400, { erro: "CNPJ inválido." });
      return (await fgtsDoCliente(db, cnpj)) ?? erro(res, 404, { erro: "Cliente não encontrado." });
    },
  );

  app.post<{ Params: { cnpj: string }; Body: { competencia: string } }>(
    "/fgts/:cnpj/emitir",
    {
      schema: {
        params: paramsCliente,
        body: {
          type: "object",
          properties: { competencia: { type: "string", pattern: PERIODO } },
          required: ["competencia"],
          additionalProperties: false,
        },
      },
    },
    async (req, res) => {
      if (!fila) return erro(res, 503, { erro: "Fila do worker desligada: emissão indisponível." });
      const cnpj = limparCnpj(req.params.cnpj);
      if (!validarCnpj(cnpj)) return erro(res, 400, { erro: "CNPJ inválido." });
      if (!(await clienteFgts(db, cnpj)))
        return erro(res, 404, { erro: "Cliente não encontrado." });
      const { competencia } = req.body;
      if (await emissaoEmAndamento(db, cnpj, competencia)) {
        return erro(res, 409, { erro: "Já há uma emissão desta competência na fila ou rodando." });
      }
      const emissaoId = await criarEmissao(db, cnpj, competencia, req.usuario?.id ?? null);
      try {
        await fila.pedir({ emissaoId, cnpj, competencia });
      } catch {
        await marcarEmissaoFalhou(db, emissaoId, "Fila indisponível ao publicar o pedido.");
        return erro(res, 503, { erro: "Fila do worker indisponível agora." });
      }
      return res.code(202).send({ id: emissaoId });
    },
  );

  app.post<{ Params: { id: string } }>(
    "/fgts/emissoes/:id/cancelar",
    {
      schema: {
        params: {
          type: "object",
          properties: { id: { type: "string", pattern: "^\\d{1,9}$" } },
          required: ["id"],
        },
      },
    },
    async (req, res) => {
      if (!(await cancelarEmissaoFgts(db, Number(req.params.id))))
        return erro(res, 409, { erro: "Este pedido não está mais em andamento." });
      return { ok: true };
    },
  );

  // PDF guardado (não roda o robô de novo).
  app.get<{ Params: { id: string } }>(
    "/fgts/guias/:id/pdf",
    {
      schema: {
        params: {
          type: "object",
          properties: { id: { type: "string", pattern: "^\\d{1,9}$" } },
          required: ["id"],
        },
      },
    },
    async (req, res) => {
      const id = Number(req.params.id);
      const [g] = await db
        .select({ cliente: guias.cliente, periodo: guias.periodo, tipo: guias.tipo })
        .from(guias)
        .where(eq(guias.id, id));
      if (g?.tipo !== "fgts") return erro(res, 404, { erro: "Guia não encontrada." });
      const pdf = await lerPdfGuia(db, id);
      if (!pdf) return erro(res, 404, { erro: "O PDF desta guia não foi guardado." });
      return enviarPdf(res, `fgts-${g.cliente}-${g.periodo}-${id}.pdf`, pdf);
    },
  );
}
