import type { Db } from "@zen/db";
import { type ClienteIntegra, DfeError } from "@zen/dfe-client";
import {
  ehSistemaParcelamento,
  limparCnpj,
  type RespostaErroIntegra,
  type SistemaParcelamento,
  validarCnpj,
} from "@zen/shared";
import type { FastifyInstance, FastifyReply } from "fastify";
import {
  guiaDaParcela,
  listarParcelamentos,
  parcelamentosDoCliente,
  parcelasParaEmitir,
  temParcelamentoAtivo,
} from "../services/parcelamentos.ts";

type ParamsCliente = { cnpj: string };
type ParamsModalidade = { cnpj: string; sistema: string };

const paramsCliente = {
  type: "object",
  properties: { cnpj: { type: "string", maxLength: 18 } },
  required: ["cnpj"],
} as const;

const paramsModalidade = {
  type: "object",
  properties: {
    cnpj: { type: "string", maxLength: 18 },
    sistema: { type: "string", maxLength: 12 },
  },
  required: ["cnpj", "sistema"],
} as const;

const erro = (res: FastifyReply, status: number, corpo: RespostaErroIntegra) =>
  res.code(status).send(corpo);

/** Erro do Integra para a tela: a mensagem do DfeError já vem sem números de documento. */
function responderErroIntegra(res: FastifyReply, e: unknown) {
  if (!(e instanceof DfeError)) throw e;
  if (e.codigo?.endsWith("ER_N015")) {
    return erro(res, 422, {
      erro:
        "Há 7 ou mais parcelas em aberto: a Receita só emite essas guias pelo portal do " +
        "Simples Nacional ou pelo e-CAC.",
      codigo: e.codigo,
    });
  }
  if (e.status === 403) {
    return erro(res, 502, {
      erro: "A Receita negou o acesso: confira a procuração do cliente no e-CAC para a BMN.",
      codigo: e.codigo,
    });
  }
  return erro(res, e.temporario ? 503 : 502, { erro: e.message, codigo: e.codigo });
}

/**
 * Integra Contador: as rotas de parcelas e guia chamam a Receita na hora (cobrado).
 * Sem `integra` (variáveis INTEGRA_* ausentes), essas duas respondem 503.
 */
export function rotasParcelamentos(app: FastifyInstance, db: Db, integra?: ClienteIntegra) {
  app.get<{ Querystring: { cliente?: string; situacao?: "ativos" | "todos" } }>(
    "/parcelamentos",
    {
      schema: {
        querystring: {
          type: "object",
          properties: {
            cliente: { type: "string", maxLength: 18 },
            situacao: { type: "string", enum: ["ativos", "todos"], default: "todos" },
          },
        },
      },
    },
    async (req, res) => {
      const somenteAtivos = req.query.situacao === "ativos";
      if (req.query.cliente === undefined) return listarParcelamentos(db, { somenteAtivos });

      // O Integra só aceita pessoa jurídica: aqui não há CPF.
      const cliente = limparCnpj(req.query.cliente);
      if (!validarCnpj(cliente)) {
        return res.code(400).send({ erro: "cliente deve ser um CNPJ válido" });
      }
      return listarParcelamentos(db, { cliente, somenteAtivos });
    },
  );

  app.get<{ Params: ParamsCliente }>(
    "/parcelamentos/:cnpj",
    { schema: { params: paramsCliente } },
    async (req, res) => {
      const cliente = limparCnpj(req.params.cnpj);
      if (!validarCnpj(cliente)) return erro(res, 400, { erro: "CNPJ inválido" });
      const dados = await parcelamentosDoCliente(db, cliente);
      if (!dados) return erro(res, 404, { erro: "Nenhum parcelamento deste cliente no banco." });
      return dados;
    },
  );

  /** Valida CNPJ e modalidade e confere no banco que há parcelamento ativo. */
  async function prepararChamada(
    params: ParamsModalidade,
    res: FastifyReply,
  ): Promise<{ cliente: string; sistema: SistemaParcelamento; integra: ClienteIntegra } | null> {
    const cliente = limparCnpj(params.cnpj);
    const sistema = params.sistema.toUpperCase();
    if (!validarCnpj(cliente)) {
      erro(res, 400, { erro: "CNPJ inválido" });
      return null;
    }
    if (!ehSistemaParcelamento(sistema)) {
      erro(res, 400, { erro: "Modalidade de parcelamento desconhecida" });
      return null;
    }
    if (!integra) {
      erro(res, 503, {
        erro: "Integra Contador não configurado: defina as variáveis INTEGRA_* no .env.",
      });
      return null;
    }
    if (!(await temParcelamentoAtivo(db, cliente, sistema))) {
      erro(res, 404, {
        erro: "Não há parcelamento ativo do cliente nessa modalidade no banco. Rode o sync.",
      });
      return null;
    }
    return { cliente, sistema, integra };
  }

  // POST porque cada chamada é cobrada: não pode ser disparada por um prefetch ou robô.
  app.post<{ Params: ParamsModalidade }>(
    "/parcelamentos/:cnpj/:sistema/parcelas",
    { schema: { params: paramsModalidade } },
    async (req, res) => {
      const alvo = await prepararChamada(req.params, res);
      if (!alvo) return res;
      try {
        return await parcelasParaEmitir(alvo.integra, alvo.cliente, alvo.sistema);
      } catch (e) {
        return responderErroIntegra(res, e);
      }
    },
  );

  app.post<{ Params: ParamsModalidade; Body: { parcela: string } }>(
    "/parcelamentos/:cnpj/:sistema/guia",
    {
      schema: {
        params: paramsModalidade,
        body: {
          type: "object",
          properties: { parcela: { type: "string", pattern: "^\\d{4}-(0[1-9]|1[0-2])$" } },
          required: ["parcela"],
          additionalProperties: false,
        },
      },
    },
    async (req, res) => {
      const alvo = await prepararChamada(req.params, res);
      if (!alvo) return res;
      try {
        const r = await guiaDaParcela(alvo.integra, alvo.cliente, alvo.sistema, req.body.parcela);
        if ("avisos" in r) {
          return erro(res, 422, {
            erro: r.avisos.join(" ") || "A Receita não emitiu a guia desta parcela.",
          });
        }
        const nome = `das-${alvo.sistema.toLowerCase()}-${req.body.parcela}.pdf`;
        return res
          .type("application/pdf")
          .header("Content-Disposition", `attachment; filename="${nome}"`)
          .header("Cache-Control", "no-store")
          .send(r.pdf);
      } catch (e) {
        return responderErroIntegra(res, e);
      }
    },
  );
}
