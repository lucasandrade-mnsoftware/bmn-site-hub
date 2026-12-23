import {
  type Db,
  gravarSimples,
  marcarMesSemValorSimples,
  operacoesParaLinhas,
  registrarGuia,
} from "@zen/db";
import {
  type ClienteIntegra,
  CNPJ_TRIAL_INTEGRA,
  consultarDeclaracoesPgdas,
  textoDoPdf,
  totalDebitoDeclaracaoPgdas,
} from "@zen/dfe-client";
import {
  ehAtividadeSimples,
  limparCnpj,
  type PedidoCalculoSimples,
  type QuadroSimples,
  validarCnpj,
} from "@zen/shared";
import type { FastifyInstance, FastifyReply } from "fastify";
import { faturamentoNotas } from "../services/faturamento.ts";
import {
  anosSincronizados,
  calcular,
  clienteConhecido,
  dasDoCliente,
  documentoDaDeclaracao,
  extratoDas,
  gerarDas,
  listarSimples,
  simplesDoCliente,
  temDeclaracao,
} from "../services/simples.ts";
import { enviarPdf, erro, INTEGRA_NAO_CONFIGURADO, responderErroIntegra } from "./erros-integra.ts";

const PERIODO = "^\\d{4}-(0[1-9]|1[0-2])$";

type ParamsCliente = { cnpj: string };

const paramsCliente = {
  type: "object",
  properties: { cnpj: { type: "string", maxLength: 18 } },
  required: ["cnpj"],
} as const;

const queryAno = {
  type: "object",
  properties: { ano: { type: "integer", minimum: 2018, maximum: 2100 } },
} as const;

/** Mensagens da Receita quando ela não devolve o documento. */
const semDocumento = (res: FastifyReply, avisos: string[], padrao: string) =>
  erro(res, 422, { erro: avisos.join(" ") || padrao });

/**
 * Simples Nacional (PGDAS-D). As rotas GET leem o banco; as POST chamam o Integra na hora
 * (cobrado) e só depois de conferir no banco que faz sentido (cliente consultado, mês
 * declarado, DAS do cliente). Nenhuma rota transmite declaração.
 */
export function rotasSimples(app: FastifyInstance, db: Db, integra?: ClienteIntegra) {
  app.get<{ Querystring: { ano?: number } }>(
    "/simples",
    { schema: { querystring: queryAno } },
    async (req): Promise<QuadroSimples> => {
      const anos = await anosSincronizados(db);
      const ano = req.query.ano ?? anos[0] ?? null;
      return { ano, anos, clientes: ano === null ? [] : await listarSimples(db, ano) };
    },
  );

  app.get<{ Params: ParamsCliente; Querystring: { ano?: number } }>(
    "/simples/:cnpj",
    { schema: { params: paramsCliente, querystring: queryAno } },
    async (req, res) => {
      const cliente = limparCnpj(req.params.cnpj);
      // O cliente de demonstração do sync --trial também pode ser visto (só leitura).
      if (!validarCnpj(cliente) && cliente !== CNPJ_TRIAL_INTEGRA) {
        return erro(res, 400, { erro: "CNPJ inválido" });
      }
      const dados = await simplesDoCliente(db, cliente, req.query.ano);
      if (!dados) {
        return erro(res, 404, {
          erro: "Este cliente (ou ano) ainda não foi consultado. Rode o sync.",
        });
      }
      return dados;
    },
  );

  // Faturamento pelas notas (banco, sem Integra): 12 meses até `ate` (padrão: mês atual).
  app.get<{ Params: ParamsCliente; Querystring: { ate?: string } }>(
    "/simples/:cnpj/faturamento",
    {
      schema: {
        params: paramsCliente,
        querystring: { type: "object", properties: { ate: { type: "string", pattern: PERIODO } } },
      },
    },
    async (req, res) => {
      const cliente = limparCnpj(req.params.cnpj);
      if (!validarCnpj(cliente) && cliente !== CNPJ_TRIAL_INTEGRA) {
        return erro(res, 400, { erro: "CNPJ inválido" });
      }
      const ate =
        req.query.ate ??
        new Intl.DateTimeFormat("en-CA", { timeZone: "America/Recife" })
          .format(new Date())
          .slice(0, 7);
      return faturamentoNotas(db, cliente, ate);
    },
  );

  /** CNPJ válido, Integra configurado e cliente já consultado pelo sync. */
  async function preparar(
    params: ParamsCliente,
    res: FastifyReply,
  ): Promise<{ cliente: string; integra: ClienteIntegra } | null> {
    const cliente = limparCnpj(params.cnpj);
    if (cliente === CNPJ_TRIAL_INTEGRA) {
      erro(res, 422, {
        erro:
          "Cliente de demonstração (sync --trial): os botões só funcionam com clientes reais " +
          "e o Integra Contador em produção.",
      });
      return null;
    }
    if (!validarCnpj(cliente)) {
      erro(res, 400, { erro: "CNPJ inválido" });
      return null;
    }
    if (!integra) {
      erro(res, 503, INTEGRA_NAO_CONFIGURADO);
      return null;
    }
    if (!(await clienteConhecido(db, cliente))) {
      erro(res, 404, { erro: "Cliente ainda não consultado no Simples. Rode o sync:simples." });
      return null;
    }
    return { cliente, integra };
  }

  /**
   * Atualizar da Receita: consulta as declarações e DAS do PGDAS-D do ano e grava (o mesmo
   * que o `sync:simples`). Devolve quantos meses vieram.
   */
  app.post<{ Params: ParamsCliente; Body: { ano: number } }>(
    "/simples/:cnpj/atualizar",
    {
      schema: {
        params: paramsCliente,
        body: {
          type: "object",
          properties: { ano: { type: "integer", minimum: 2018, maximum: 2100 } },
          required: ["ano"],
          additionalProperties: false,
        },
      },
    },
    async (req, res) => {
      const alvo = await preparar(req.params, res);
      if (!alvo) return res;
      try {
        const periodos = await consultarDeclaracoesPgdas(alvo.integra, alvo.cliente, req.body.ano);
        await gravarSimples(
          db,
          alvo.cliente,
          req.body.ano,
          operacoesParaLinhas(alvo.cliente, periodos),
        );
        return { meses: periodos.length };
      } catch (e) {
        return responderErroIntegra(res, e);
      }
    },
  );

  // POST porque cada chamada é cobrada: não pode ser disparada por um prefetch ou robô.
  app.post<{ Params: ParamsCliente; Body: { periodo: string; dataConsolidacao?: string } }>(
    "/simples/:cnpj/das",
    {
      schema: {
        params: paramsCliente,
        body: {
          type: "object",
          properties: {
            periodo: { type: "string", pattern: PERIODO },
            dataConsolidacao: { type: "string", pattern: "^\\d{4}-\\d{2}-\\d{2}$" },
          },
          required: ["periodo"],
          additionalProperties: false,
        },
      },
    },
    async (req, res) => {
      const alvo = await preparar(req.params, res);
      if (!alvo) return res;
      if (!(await temDeclaracao(db, alvo.cliente, req.body.periodo))) {
        return erro(res, 404, {
          erro: "Não há declaração deste mês no banco: o DAS só sai depois de declarar. Rode o sync.",
        });
      }
      try {
        const r = await gerarDas(
          alvo.integra,
          alvo.cliente,
          req.body.periodo,
          req.body.dataConsolidacao,
        );
        if ("avisos" in r) {
          // E0139 = mês declarado sem valor devido: grava para o mês sair como em dia.
          if (r.avisos.some((a) => /E0139|n[ãa]o haver valor devido/i.test(a))) {
            await marcarMesSemValorSimples(db, alvo.cliente, req.body.periodo);
          }
          return semDocumento(res, r.avisos, "A Receita não emitiu o DAS deste mês.");
        }
        await registrarGuia(db, {
          cliente: alvo.cliente,
          tipo: "das_simples",
          periodo: req.body.periodo,
          numeroDocumento: r.numeroDocumento,
          vencimento: r.vencimento,
          pagarAte: r.pagarAte,
          valores: r.valores,
          origem: "painel",
          geradoPor: req.usuario?.id ?? null,
        });
        return enviarPdf(res, `das-simples-${req.body.periodo}.pdf`, r.pdf);
      } catch (e) {
        return responderErroIntegra(res, e);
      }
    },
  );

  app.post<{ Params: ParamsCliente; Body: { numeroDas: string } }>(
    "/simples/:cnpj/extrato",
    {
      schema: {
        params: paramsCliente,
        body: {
          type: "object",
          properties: { numeroDas: { type: "string", pattern: "^\\d{17}$" } },
          required: ["numeroDas"],
          additionalProperties: false,
        },
      },
    },
    async (req, res) => {
      const alvo = await preparar(req.params, res);
      if (!alvo) return res;
      if (!(await dasDoCliente(db, alvo.cliente, req.body.numeroDas))) {
        return erro(res, 404, { erro: "Este DAS não está no banco para este cliente." });
      }
      try {
        const r = await extratoDas(alvo.integra, alvo.cliente, req.body.numeroDas);
        if ("avisos" in r) return semDocumento(res, r.avisos, "A Receita não devolveu o extrato.");
        return enviarPdf(res, `extrato-das-${req.body.numeroDas}.pdf`, r.pdf);
      } catch (e) {
        return responderErroIntegra(res, e);
      }
    },
  );

  app.post<{
    Params: ParamsCliente;
    Body: { periodo: string; documento: "declaracao" | "recibo" };
  }>(
    "/simples/:cnpj/declaracao",
    {
      schema: {
        params: paramsCliente,
        body: {
          type: "object",
          properties: {
            periodo: { type: "string", pattern: PERIODO },
            documento: { type: "string", enum: ["declaracao", "recibo"] },
          },
          required: ["periodo", "documento"],
          additionalProperties: false,
        },
      },
    },
    async (req, res) => {
      const alvo = await preparar(req.params, res);
      if (!alvo) return res;
      if (!(await temDeclaracao(db, alvo.cliente, req.body.periodo))) {
        return erro(res, 404, { erro: "Não há declaração deste mês no banco. Rode o sync." });
      }
      try {
        const r = await documentoDaDeclaracao(
          alvo.integra,
          alvo.cliente,
          req.body.periodo,
          req.body.documento,
        );
        if ("avisos" in r)
          return semDocumento(res, r.avisos, "A Receita não devolveu o documento.");
        // A declaração diz o débito do mês: 0,00 = sem valor devido (leitura falhou = ignora).
        if (req.body.documento === "declaracao") {
          const total = totalDebitoDeclaracaoPgdas(await textoDoPdf(r.pdf).catch(() => ""));
          if (total === 0) await marcarMesSemValorSimples(db, alvo.cliente, req.body.periodo);
        }
        return enviarPdf(res, `pgdasd-${req.body.documento}-${req.body.periodo}.pdf`, r.pdf);
      } catch (e) {
        return responderErroIntegra(res, e);
      }
    },
  );

  app.post<{ Params: ParamsCliente; Body: PedidoCalculoSimples }>(
    "/simples/:cnpj/calcular",
    {
      schema: {
        params: paramsCliente,
        body: {
          type: "object",
          properties: {
            periodo: { type: "string", pattern: PERIODO },
            tipoDeclaracao: { type: "string", enum: ["original", "retificadora"] },
            estabelecimentos: {
              type: "array",
              minItems: 1,
              maxItems: 50,
              items: {
                type: "object",
                properties: {
                  cnpj: { type: "string", maxLength: 18 },
                  atividades: {
                    type: "array",
                    maxItems: 43,
                    items: {
                      type: "object",
                      properties: {
                        idAtividade: { type: "integer", minimum: 1, maximum: 43 },
                        valor: { type: "number", minimum: 0, maximum: 1e12 },
                      },
                      required: ["idAtividade", "valor"],
                      additionalProperties: false,
                    },
                  },
                },
                required: ["cnpj", "atividades"],
                additionalProperties: false,
              },
            },
            folhasSalario: {
              type: "array",
              maxItems: 13,
              items: {
                type: "object",
                properties: {
                  periodo: { type: "string", pattern: PERIODO },
                  valor: { type: "number", minimum: 0, maximum: 1e12 },
                },
                required: ["periodo", "valor"],
                additionalProperties: false,
              },
            },
          },
          required: ["periodo", "tipoDeclaracao", "estabelecimentos"],
          additionalProperties: false,
        },
      },
    },
    async (req, res) => {
      // Estabelecimentos: CNPJ válido e da mesma raiz do cliente (matriz e filiais).
      // Conferido antes do banco e do Integra: não depende de nenhum dos dois.
      const raiz = limparCnpj(req.params.cnpj).slice(0, 8);
      for (const e of req.body.estabelecimentos) {
        const cnpj = limparCnpj(e.cnpj);
        if (!validarCnpj(cnpj) || cnpj.slice(0, 8) !== raiz) {
          return erro(res, 400, {
            erro: "Cada estabelecimento deve ser um CNPJ válido da mesma raiz do cliente.",
          });
        }
        if (e.atividades.some((a) => !ehAtividadeSimples(a.idAtividade))) {
          return erro(res, 400, { erro: "Atividade desconhecida no PGDAS-D." });
        }
      }
      const alvo = await preparar(req.params, res);
      if (!alvo) return res;
      try {
        return await calcular(alvo.integra, alvo.cliente, {
          ...req.body,
          estabelecimentos: req.body.estabelecimentos.map((e) => ({
            ...e,
            cnpj: limparCnpj(e.cnpj),
          })),
        });
      } catch (e) {
        return responderErroIntegra(res, e);
      }
    },
  );
}
