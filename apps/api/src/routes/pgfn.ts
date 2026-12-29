import { type Db, lerArquivoGuardado, pgfnEmissoes } from "@zen/db";
import {
  limparCnpj,
  NOME_NATUREZA_PGFN,
  type NovoParcelamentoPgfn,
  validarCnpj,
} from "@zen/shared";
import { eq } from "drizzle-orm";
import type { FastifyInstance } from "fastify";
import type { FilaPgfn } from "../services/fila.ts";
import {
  cancelarEmissaoPgfn,
  clienteExiste,
  criarEmissaoPgfn,
  criarParcelamentoPgfn,
  desativarParcelamentoPgfn,
  detalheParcelamentoPgfn,
  emissaoPgfnEmAndamento,
  listarParcelamentosPgfn,
  marcarEmissaoPgfnFalhou,
  marcarEnvioPgfn,
  parcelamentoPgfnAtivo,
  planoPgfnDoMes,
} from "../services/pgfn.ts";
import { enviarPdf, erro } from "./erros-integra.ts";

const PERIODO = "^\\d{4}-(0[1-9]|1[0-2])$";
const paramsId = {
  type: "object",
  properties: { id: { type: "string", pattern: "^\\d{1,9}$" } },
  required: ["id"],
} as const;

/**
 * Parcelamentos da PGFN. Não há API: o painel cadastra o parcelamento e, no "Gerar guia",
 * só grava o pedido e publica na fila. O robô local abre o SISPAR numa janela visível, já
 * preenchido, e uma pessoa resolve o captcha (nada aqui contorna o captcha).
 */
export function rotasPgfn(app: FastifyInstance, db: Db, fila?: FilaPgfn) {
  app.get("/pgfn/parcelamentos", async () => listarParcelamentosPgfn(db));

  app.get<{ Params: { id: string } }>(
    "/pgfn/parcelamentos/:id",
    { schema: { params: paramsId } },
    async (req, res) => {
      const d = await detalheParcelamentoPgfn(db, Number(req.params.id));
      return d ?? erro(res, 404, { erro: "Parcelamento não encontrado." });
    },
  );

  /** PDF da guia emitida, lido do armazenamento gravado na emissão (local ou R2). */
  app.get<{ Params: { id: string } }>(
    "/pgfn/emissoes/:id/pdf",
    { schema: { params: paramsId } },
    async (req, res) => {
      const id = Number(req.params.id);
      const [e] = await db
        .select({ armazenamento: pgfnEmissoes.armazenamento, arquivo: pgfnEmissoes.arquivo })
        .from(pgfnEmissoes)
        .where(eq(pgfnEmissoes.id, id));
      if (!e?.arquivo || !e.armazenamento)
        return erro(res, 404, { erro: "Esta emissão não tem PDF guardado." });
      const pdf = await lerArquivoGuardado(
        { armazenamento: e.armazenamento, caminho: e.arquivo },
        db,
      );
      if (!pdf)
        return erro(res, 404, {
          erro:
            e.armazenamento === "local"
              ? "O PDF está no computador onde o robô rodou e não foi achado aqui."
              : "Não consegui ler o PDF no armazenamento.",
        });
      return enviarPdf(res, `pgfn-emissao-${id}.pdf`, pdf);
    },
  );

  app.post<{ Body: NovoParcelamentoPgfn }>(
    "/pgfn/parcelamentos",
    {
      schema: {
        body: {
          type: "object",
          properties: {
            cliente: { type: "string", maxLength: 18 },
            numero: { type: "string", minLength: 1, maxLength: 40 },
            natureza: { type: "string", enum: Object.keys(NOME_NATUREZA_PGFN) },
            observacao: { type: ["string", "null"], maxLength: 300 },
          },
          required: ["cliente", "numero", "natureza"],
          additionalProperties: false,
        },
      },
    },
    async (req, res) => {
      const cliente = limparCnpj(req.body.cliente);
      if (!validarCnpj(cliente)) return erro(res, 400, { erro: "CNPJ inválido." });
      if (!(await clienteExiste(db, cliente)))
        return erro(res, 404, { erro: "Cliente não cadastrado no painel." });
      const numero = req.body.numero.trim();
      if (!numero) return erro(res, 400, { erro: "Informe o número do parcelamento." });
      const id = await criarParcelamentoPgfn(
        db,
        { ...req.body, cliente, numero, observacao: req.body.observacao?.trim() || null },
        req.usuario?.id ?? null,
      );
      return res.code(201).send({ id });
    },
  );

  app.post<{ Params: { id: string } }>(
    "/pgfn/parcelamentos/:id/desativar",
    { schema: { params: paramsId } },
    async (req, res) => {
      if (!(await desativarParcelamentoPgfn(db, Number(req.params.id))))
        return erro(res, 404, { erro: "Parcelamento não encontrado." });
      return { ok: true };
    },
  );

  app.post<{
    Params: { id: string };
    Body: { competencia: string; pendentes?: boolean; enviar?: boolean };
  }>(
    "/pgfn/parcelamentos/:id/emitir",
    {
      schema: {
        params: paramsId,
        body: {
          type: "object",
          properties: {
            competencia: { type: "string", pattern: PERIODO },
            // Também as parcelas em atraso (cada uma vira outra guia).
            pendentes: { type: "boolean" },
            // "Mandar pro cliente": sem ele, só gera a guia.
            enviar: { type: "boolean" },
          },
          required: ["competencia"],
          additionalProperties: false,
        },
      },
    },
    async (req, res) => {
      if (!fila) return erro(res, 503, { erro: "Fila do worker desligada." });
      const id = Number(req.params.id);
      if (!(await parcelamentoPgfnAtivo(db, id)))
        return erro(res, 404, { erro: "Parcelamento não encontrado." });
      if (await emissaoPgfnEmAndamento(db, id))
        return erro(res, 409, { erro: "Já há uma guia deste parcelamento na fila ou aberta." });
      const emissaoId = await criarEmissaoPgfn(
        db,
        id,
        req.body.competencia,
        req.usuario?.id ?? null,
        req.body.pendentes === true,
      );
      try {
        await fila.pedir({ emissaoId, enviar: req.body.enviar === true });
      } catch {
        await marcarEmissaoPgfnFalhou(db, emissaoId, "Fila indisponível ao publicar o pedido.");
        return erro(res, 503, { erro: "Fila do worker indisponível agora." });
      }
      return res.code(202).send({ id: emissaoId });
    },
  );

  /**
   * Todas as guias do mês: gera (nova emissão na fila) as que faltam e manda para envio as já
   * geradas e não enviadas. O worker abre uma janela por vez; o envio vai para o número de
   * teste ou para o cliente, conforme ENVIO_GUIAS_MODO no worker.
   */
  app.post<{ Body: { competencia: string; pendentes?: boolean } }>(
    "/pgfn/emitir-mes",
    {
      schema: {
        body: {
          type: "object",
          properties: {
            competencia: { type: "string", pattern: PERIODO },
            // Também as parcelas em atraso (cada uma vira outra guia).
            pendentes: { type: "boolean" },
          },
          required: ["competencia"],
          additionalProperties: false,
        },
      },
    },
    async (req, res) => {
      if (!fila) return erro(res, 503, { erro: "Fila do worker desligada." });
      const { aGerar, aEnviar, pulados } = await planoPgfnDoMes(db, req.body.competencia);
      let gerar = 0;
      let enviar = 0;
      try {
        for (const emissaoId of aEnviar) {
          await fila.pedir({ emissaoId });
          enviar++;
        }
        for (const id of aGerar) {
          const emissaoId = await criarEmissaoPgfn(
            db,
            id,
            req.body.competencia,
            req.usuario?.id ?? null,
            req.body.pendentes === true,
          );
          try {
            await fila.pedir({ emissaoId });
          } catch (e) {
            await marcarEmissaoPgfnFalhou(db, emissaoId, "Fila indisponível ao publicar o pedido.");
            throw e;
          }
          gerar++;
        }
      } catch {
        return erro(res, 503, {
          erro: `Fila do worker indisponível; ${gerar + enviar} pedido(s) já foram para a fila.`,
        });
      }
      return res.code(202).send({ gerar, enviar, pulados });
    },
  );

  /** Caixinha "Enviada ao cliente", editada à mão no painel. */
  app.post<{ Params: { id: string }; Body: { enviada: boolean } }>(
    "/pgfn/emissoes/:id/enviada",
    {
      schema: {
        params: paramsId,
        body: {
          type: "object",
          properties: { enviada: { type: "boolean" } },
          required: ["enviada"],
          additionalProperties: false,
        },
      },
    },
    async (req, res) => {
      if (!(await marcarEnvioPgfn(db, Number(req.params.id), req.body.enviada)))
        return erro(res, 404, { erro: "Emissão não encontrada." });
      return { ok: true };
    },
  );

  /** Cancela um pedido de guia preso na fila (ex.: nenhum robô local ligado). */
  app.post<{ Params: { id: string } }>(
    "/pgfn/emissoes/:id/cancelar",
    { schema: { params: paramsId } },
    async (req, res) => {
      if (!(await cancelarEmissaoPgfn(db, Number(req.params.id))))
        return erro(res, 409, { erro: "Este pedido não está mais em andamento." });
      return { ok: true };
    },
  );
}
