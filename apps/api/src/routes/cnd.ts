import { clientes, type Db, gravarCndFederal, ultimaCndFederal } from "@zen/db";
import { type ClienteCnd, DfeError } from "@zen/dfe-client";
import { type CndFederal, limparCnpj, validarCnpj } from "@zen/shared";
import { eq } from "drizzle-orm";
import type { FastifyInstance } from "fastify";

/**
 * "Consultar agora" da certidão federal na ficha do cliente (Consulta CND do SERPRO;
 * 1 consulta, cobrada). POST porque é cobrado. Sem CND_* no ambiente, 503.
 */
export function rotasCnd(app: FastifyInstance, db: Db, cnd?: ClienteCnd) {
  app.post<{ Params: { cnpj: string } }>(
    "/clientes/:cnpj/cnd",
    {
      schema: {
        params: {
          type: "object",
          properties: { cnpj: { type: "string", maxLength: 18 } },
          required: ["cnpj"],
        },
      },
    },
    async (req, res) => {
      if (!cnd) {
        return res.code(503).send({
          erro: "Consulta CND não configurada: defina CND_CONSUMER_KEY e CND_CONSUMER_SECRET.",
        });
      }
      const cnpj = limparCnpj(req.params.cnpj);
      if (!validarCnpj(cnpj)) return res.code(400).send({ erro: "CNPJ inválido." });
      const [c] = await db
        .select({ cnpj: clientes.cnpj })
        .from(clientes)
        .where(eq(clientes.cnpj, cnpj));
      if (!c) return res.code(404).send({ erro: "Cliente não encontrado." });
      try {
        const r = await cnd.consultarFederal(cnpj);
        await gravarCndFederal(db, {
          cliente: cnpj,
          situacao: r.situacao,
          status: r.status,
          mensagem: r.mensagem,
          tipo: r.tipo,
          codigoControle: r.codigoControle,
          emitidaEm: r.emitidaEm ? new Date(`${r.emitidaEm}-03:00`) : null,
          validaAte: r.validaAte,
          pdf: r.pdf,
        });
      } catch (e) {
        // Recusa ou falha do SERPRO: 503 se temporária, 422 se não (proxies mangam 502).
        const temporaria = e instanceof DfeError && e.temporario;
        return res.code(temporaria ? 503 : 422).send({ erro: (e as Error).message.slice(0, 300) });
      }
      const u = await ultimaCndFederal(db, cnpj);
      if (!u) return res.code(500).send({ erro: "Certidão não gravada." });
      return {
        ...u,
        emitidaEm: u.emitidaEm?.toISOString() ?? null,
        consultadaEm: u.consultadaEm.toISOString(),
      } satisfies CndFederal;
    },
  );
}
