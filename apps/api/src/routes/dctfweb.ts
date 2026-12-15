import { type Db, gravarMesDctfweb, mesDctfwebDeclarado, registrarGuia } from "@zen/db";
import {
  type ClienteIntegra,
  consultarReciboDctfweb,
  ehDeclaracaoEmAndamento,
  ehSemProcuracao,
  gerarGuiaDctfweb,
  lerPdfGuiaDctfweb,
  lerPdfReciboDctfweb,
} from "@zen/dfe-client";
import {
  AVISO_DCTFWEB_EM_ANDAMENTO,
  AVISO_DCTFWEB_SEM_PROCURACAO,
  type GuiaComReciboDctfweb,
  limparCnpj,
  validarCnpj,
} from "@zen/shared";
import type { FastifyInstance, FastifyReply } from "fastify";
import { clienteDctfweb, dctfwebDoCliente, listarDctfweb } from "../services/dctfweb.ts";
import { enviarPdf, erro, INTEGRA_NAO_CONFIGURADO, responderErroIntegra } from "./erros-integra.ts";

const PERIODO = "^\\d{4}-(0[1-9]|1[0-2])$";

const paramsCliente = {
  type: "object",
  properties: { cnpj: { type: "string", maxLength: 18 } },
  required: ["cnpj"],
} as const;

const corpoPeriodo = {
  type: "object",
  properties: { periodo: { type: "string", pattern: PERIODO } },
  required: ["periodo"],
  additionalProperties: false,
} as const;

/**
 * DCTFWeb previdenciária. Os GET leem o banco; os POST chamam o Integra na hora (recibo é
 * consulta, guia é emissão; ambos cobrados). Nenhuma rota transmite declaração.
 */
export function rotasDctfweb(app: FastifyInstance, db: Db, integra?: ClienteIntegra) {
  app.get("/dctfweb", async () => listarDctfweb(db));

  app.get<{ Params: { cnpj: string } }>(
    "/dctfweb/:cnpj",
    { schema: { params: paramsCliente } },
    async (req, res) => {
      const cnpj = limparCnpj(req.params.cnpj);
      if (!validarCnpj(cnpj)) return erro(res, 400, { erro: "CNPJ inválido." });
      return (
        (await dctfwebDoCliente(db, cnpj)) ?? erro(res, 404, { erro: "Cliente não encontrado." })
      );
    },
  );

  /** Confere integra, CNPJ e cliente. */
  async function preparar(cnpjBruto: string, res: FastifyReply) {
    if (!integra) {
      erro(res, 503, INTEGRA_NAO_CONFIGURADO);
      return null;
    }
    const cnpj = limparCnpj(cnpjBruto);
    if (!validarCnpj(cnpj)) {
      erro(res, 400, { erro: "CNPJ inválido." });
      return null;
    }
    if (!(await clienteDctfweb(db, cnpj))) {
      erro(res, 404, { erro: "Cliente não encontrado." });
      return null;
    }
    return { cnpj, integra };
  }

  // POST porque é cobrado: não pode ser disparado por prefetch ou robô.
  app.post<{ Params: { cnpj: string }; Body: { periodo: string } }>(
    "/dctfweb/:cnpj/recibo",
    { schema: { params: paramsCliente, body: corpoPeriodo } },
    async (req, res) => {
      const alvo = await preparar(req.params.cnpj, res);
      if (!alvo) return res;
      const { periodo } = req.body;
      try {
        const r = await consultarReciboDctfweb(alvo.integra, alvo.cnpj, periodo);
        if (!r.pdf) {
          const aviso = r.avisos.map((a) => a.texto).join(" ") || null;
          await gravarMesDctfweb(db, alvo.cnpj, periodo, false, aviso);
          return erro(res, 422, { erro: aviso ?? "Não há recibo da DCTFWeb deste mês." });
        }
        await gravarMesDctfweb(
          db,
          alvo.cnpj,
          periodo,
          true,
          null,
          await lerPdfReciboDctfweb(r.pdf),
        );
        return enviarPdf(res, `recibo-dctfweb-${alvo.cnpj}-${periodo}.pdf`, r.pdf);
      } catch (e) {
        // Declaração aberta e não transmitida: sem recibo nem guia. Registra o mês assim.
        if (ehDeclaracaoEmAndamento(e)) {
          await gravarMesDctfweb(db, alvo.cnpj, periodo, false, AVISO_DCTFWEB_EM_ANDAMENTO);
          return erro(res, 422, { erro: AVISO_DCTFWEB_EM_ANDAMENTO });
        }
        // Cliente sem procuração no e-CAC para a BMN: registra o mês com o aviso claro.
        if (ehSemProcuracao(e)) {
          await gravarMesDctfweb(db, alvo.cnpj, periodo, false, AVISO_DCTFWEB_SEM_PROCURACAO);
          return erro(res, 422, { erro: AVISO_DCTFWEB_SEM_PROCURACAO });
        }
        return responderErroIntegra(res, e);
      }
    },
  );

  app.post<{ Params: { cnpj: string }; Body: { periodo: string } }>(
    "/dctfweb/:cnpj/guia",
    { schema: { params: paramsCliente, body: corpoPeriodo } },
    async (req, res) => {
      const alvo = await preparar(req.params.cnpj, res);
      if (!alvo) return res;
      const { periodo } = req.body;
      try {
        // Primeiro o recibo: sem ele o mês não foi declarado e a guia nem é pedida (não
        // gasta a emissão). Com ele, o mês fica como declarado e os dois PDFs voltam juntos.
        // Mês com recibo já gravado: não consulta de novo (é cobrado) e volta só a guia.
        let reciboPdf: Buffer | null = null;
        if (!(await mesDctfwebDeclarado(db, alvo.cnpj, periodo))) {
          const recibo = await consultarReciboDctfweb(alvo.integra, alvo.cnpj, periodo);
          if (!recibo.pdf) {
            const aviso = recibo.avisos.map((a) => a.texto).join(" ") || null;
            await gravarMesDctfweb(db, alvo.cnpj, periodo, false, aviso);
            return erro(res, 422, {
              erro: `Sem recibo da DCTFWeb deste mês (não declarada): a guia não foi gerada.${aviso ? ` ${aviso}` : ""}`,
            });
          }
          await gravarMesDctfweb(
            db,
            alvo.cnpj,
            periodo,
            true,
            null,
            await lerPdfReciboDctfweb(recibo.pdf),
          );
          reciboPdf = recibo.pdf;
        }
        const r = await gerarGuiaDctfweb(alvo.integra, alvo.cnpj, periodo);
        if (!r.pdf) {
          return erro(res, 422, {
            erro:
              r.avisos.map((a) => a.texto).join(" ") ||
              "A Receita não emitiu a guia: a declaração do mês foi transmitida?",
          });
        }
        // A API só devolve o PDF: número, vencimento e valores saem do texto dele. Se a
        // leitura falhar (layout novo), ficam nulos e a guia sai do mesmo jeito.
        const lido = await lerPdfGuiaDctfweb(r.pdf);
        await registrarGuia(db, {
          cliente: alvo.cnpj,
          tipo: "dctfweb",
          periodo,
          numeroDocumento: lido?.numeroDocumento ?? null,
          vencimento: lido?.vencimento ?? null,
          pagarAte: lido?.pagarAte ?? null,
          // Só os valores lidos (os que não se acharam ficam fora e viram null no banco).
          valores: lido
            ? Object.fromEntries(
                (["principal", "multa", "juros", "total"] as const).flatMap((k) =>
                  lido[k] === null ? [] : [[k, lido[k]]],
                ),
              )
            : null,
          detalhe:
            lido && (lido.reciboDeclaracao || lido.itens.length > 0)
              ? { reciboDeclaracao: lido.reciboDeclaracao, itens: lido.itens }
              : null,
          origem: "painel",
          geradoPor: req.usuario?.id ?? null,
        });
        // Os dois PDFs juntos (o painel baixa os dois).
        return res.header("Cache-Control", "no-store").send({
          recibo: reciboPdf ? reciboPdf.toString("base64") : null,
          guia: r.pdf.toString("base64"),
        } satisfies GuiaComReciboDctfweb);
      } catch (e) {
        // Declaração aberta e não transmitida: sem recibo nem guia. Registra o mês assim.
        if (ehDeclaracaoEmAndamento(e)) {
          await gravarMesDctfweb(db, alvo.cnpj, periodo, false, AVISO_DCTFWEB_EM_ANDAMENTO);
          return erro(res, 422, { erro: AVISO_DCTFWEB_EM_ANDAMENTO });
        }
        // Cliente sem procuração no e-CAC para a BMN: registra o mês com o aviso claro.
        if (ehSemProcuracao(e)) {
          await gravarMesDctfweb(db, alvo.cnpj, periodo, false, AVISO_DCTFWEB_SEM_PROCURACAO);
          return erro(res, 422, { erro: AVISO_DCTFWEB_SEM_PROCURACAO });
        }
        return responderErroIntegra(res, e);
      }
    },
  );
}
