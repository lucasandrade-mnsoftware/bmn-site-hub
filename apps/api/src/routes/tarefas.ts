import type { Db } from "@zen/db";
import {
  type AlteracaoTarefa,
  BAIXAS_AUTOMATICAS,
  DEPARTAMENTOS,
  limparCnpj,
  RECORRENCIAS,
  STATUS_TAREFA,
  validarCnpj,
  validarCpf,
} from "@zen/shared";
import type { FastifyInstance } from "fastify";
import {
  alterarColaborador,
  alterarServico,
  alterarTarefa,
  carregarServicosPadrao,
  criarColaborador,
  criarServico,
  type DadosColaborador,
  type DadosServico,
  gerarTarefas,
  listarAtribuicoes,
  listarEquipe,
  listarServicos,
  painelTarefas,
  salvarAtribuicao,
} from "../services/tarefas.ts";

const COMPETENCIA = "^\\d{4}-(0[1-9]|1[0-2])$";

const paramsId = {
  type: "object",
  properties: { id: { type: "integer", minimum: 1 } },
  required: ["id"],
} as const;

const colaborador = {
  nome: { type: "string", minLength: 1, maxLength: 120 },
  email: { type: ["string", "null"], maxLength: 200 },
  departamento: { type: "string", enum: DEPARTAMENTOS },
  ativo: { type: "boolean" },
} as const;

const servico = {
  codigo: { type: "string", minLength: 1, maxLength: 40, pattern: "^[A-Za-z0-9_-]+$" },
  nome: { type: "string", minLength: 1, maxLength: 160 },
  departamento: { type: "string", enum: DEPARTAMENTOS },
  recorrencia: { type: "string", enum: RECORRENCIAS },
  mesesAposCompetencia: { type: "integer", minimum: 0, maximum: 24 },
  diaPrazo: { type: "integer", minimum: 1, maximum: 31 },
  mesCompetenciaAnual: { type: ["integer", "null"], minimum: 1, maximum: 12 },
  checklist: { type: "array", maxItems: 40, items: { type: "string", maxLength: 300 } },
  baixaAutomatica: { type: ["string", "null"], enum: [...BAIXAS_AUTOMATICAS, null] },
  ativo: { type: "boolean" },
} as const;

/** CPF ou CNPJ, sem máscara. */
function documentoValido(valor: string): string | null {
  const doc = limparCnpj(valor);
  return validarCnpj(doc) || validarCpf(doc) ? doc : null;
}

/**
 * Agenda de tarefas do escritório. Sem login ainda: a API só escuta em 127.0.0.1, e
 * "autor" (quem concluiu) vem do corpo até existir usuário.
 */
export function rotasTarefas(app: FastifyInstance, db: Db) {
  // ----- Equipe
  app.get("/equipe", async () => listarEquipe(db));

  app.post<{ Body: DadosColaborador }>(
    "/equipe",
    {
      schema: {
        body: {
          type: "object",
          properties: colaborador,
          required: ["nome", "departamento"],
          additionalProperties: false,
        },
      },
    },
    async (req, res) => res.code(201).send(await criarColaborador(db, req.body)),
  );

  app.patch<{ Params: { id: number }; Body: Partial<DadosColaborador> }>(
    "/equipe/:id",
    {
      schema: {
        params: paramsId,
        body: { type: "object", properties: colaborador, additionalProperties: false },
      },
    },
    async (req, res) => {
      const c = await alterarColaborador(db, req.params.id, req.body);
      return c ?? res.code(404).send({ erro: "Colaborador não encontrado." });
    },
  );

  // ----- Catálogo de serviços
  app.get("/servicos", async () => listarServicos(db));

  app.post<{ Body: DadosServico }>(
    "/servicos",
    {
      schema: {
        body: {
          type: "object",
          properties: servico,
          required: [
            "codigo",
            "nome",
            "departamento",
            "recorrencia",
            "mesesAposCompetencia",
            "diaPrazo",
            "checklist",
            "baixaAutomatica",
          ],
          additionalProperties: false,
        },
      },
    },
    async (req, res) => {
      try {
        return res.code(201).send(await criarServico(db, req.body));
      } catch (e) {
        if (/servicos_codigo_idx|duplicate key/i.test(String((e as Error)?.cause ?? e))) {
          return res.code(409).send({ erro: "Já existe um serviço com esse código." });
        }
        throw e;
      }
    },
  );

  app.patch<{ Params: { id: number }; Body: Partial<DadosServico> }>(
    "/servicos/:id",
    {
      schema: {
        params: paramsId,
        body: { type: "object", properties: servico, additionalProperties: false },
      },
    },
    async (req, res) => {
      const s = await alterarServico(db, req.params.id, req.body);
      return s ?? res.code(404).send({ erro: "Serviço não encontrado." });
    },
  );

  app.post("/servicos/padrao", async () => ({ inseridos: await carregarServicosPadrao(db) }));

  // ----- Atribuições (a lista de clientes fica em routes/clientes.ts)
  app.get<{ Querystring: { cliente?: string; servicoId?: number } }>(
    "/atribuicoes",
    {
      schema: {
        querystring: {
          type: "object",
          properties: {
            cliente: { type: "string", maxLength: 18 },
            servicoId: { type: "integer", minimum: 1 },
          },
        },
      },
    },
    async (req, res) => {
      const cliente = req.query.cliente ? documentoValido(req.query.cliente) : undefined;
      if (cliente === null) return res.code(400).send({ erro: "Cliente inválido." });
      return listarAtribuicoes(db, { cliente, servicoId: req.query.servicoId });
    },
  );

  app.put<{
    Body: { cliente: string; servicoId: number; responsavelId: number | null; ativo: boolean };
  }>(
    "/atribuicoes",
    {
      schema: {
        body: {
          type: "object",
          properties: {
            cliente: { type: "string", maxLength: 18 },
            servicoId: { type: "integer", minimum: 1 },
            responsavelId: { type: ["integer", "null"], minimum: 1 },
            ativo: { type: "boolean" },
          },
          required: ["cliente", "servicoId", "responsavelId", "ativo"],
          additionalProperties: false,
        },
      },
    },
    async (req, res) => {
      const cliente = documentoValido(req.body.cliente);
      if (!cliente) return res.code(400).send({ erro: "Cliente inválido." });
      await salvarAtribuicao(db, { ...req.body, cliente });
      return res.code(204).send();
    },
  );

  // ----- Tarefas
  app.get<{ Querystring: { competencia?: string } }>(
    "/tarefas",
    {
      schema: {
        querystring: {
          type: "object",
          properties: { competencia: { type: "string", pattern: COMPETENCIA } },
        },
      },
    },
    async (req) => painelTarefas(db, req.query.competencia),
  );

  app.post<{ Body: { competencia: string } }>(
    "/tarefas/gerar",
    {
      schema: {
        body: {
          type: "object",
          properties: { competencia: { type: "string", pattern: COMPETENCIA } },
          required: ["competencia"],
          additionalProperties: false,
        },
      },
    },
    async (req) => gerarTarefas(db, req.body.competencia),
  );

  app.patch<{ Params: { id: number }; Body: AlteracaoTarefa }>(
    "/tarefas/:id",
    {
      schema: {
        params: paramsId,
        body: {
          type: "object",
          properties: {
            status: { type: "string", enum: STATUS_TAREFA },
            responsavelId: { type: ["integer", "null"], minimum: 1 },
            checklist: {
              type: "array",
              maxItems: 40,
              items: {
                type: "object",
                properties: {
                  texto: { type: "string", maxLength: 300 },
                  feito: { type: "boolean" },
                },
                required: ["texto", "feito"],
                additionalProperties: false,
              },
            },
            observacao: { type: ["string", "null"], maxLength: 2000 },
            autor: { type: "string", maxLength: 120 },
          },
          additionalProperties: false,
        },
      },
    },
    async (req, res) => {
      const ok = await alterarTarefa(db, req.params.id, req.body);
      return ok ? res.code(204).send() : res.code(404).send({ erro: "Tarefa não encontrada." });
    },
  );
}
