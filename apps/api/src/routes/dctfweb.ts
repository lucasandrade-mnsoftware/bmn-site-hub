import {
  type Db,
  gravarDebitosDctfweb,
  gravarMesDctfweb,
  mesDctfwebDeclarado,
  registrarGuia,
} from "@zen/db";
import {
  assinarXmlDctfweb,
  type ClienteIntegra,
  consultarDeclaracaoCompletaDctfweb,
  consultarReciboDctfweb,
  ehDeclaracaoEmAndamento,
  ehSemProcuracao,
  gerarGuiaDctfweb,
  lerPdfDeclaracaoCompletaDctfweb,
  lerPdfGuiaDctfweb,
  lerPdfReciboDctfweb,
  mascararDocumentos,
  transmitirDeclaracaoDctfweb,
} from "@zen/dfe-client";
import {
  AVISO_DCTFWEB_EM_ANDAMENTO,
  AVISO_DCTFWEB_SEM_PROCURACAO,
  CODIGOS_ORIGEM_DCTFWEB,
  type GuiaComReciboDctfweb,
  limparCnpj,
  type OrigemDctfweb,
  type ReciboDctfweb,
  saldoPorOrigemDctfweb,
  validarCnpj,
} from "@zen/shared";
import type { FastifyBaseLogger, FastifyInstance, FastifyReply } from "fastify";
import { clienteDctfweb, dctfwebDoCliente, listarDctfweb } from "../services/dctfweb.ts";
import type { FilaEnvio } from "../services/fila.ts";
import { erro, INTEGRA_NAO_CONFIGURADO, responderErroIntegra } from "./erros-integra.ts";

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

const corpoPeriodoDetalhe = {
  type: "object",
  properties: {
    periodo: { type: "string", pattern: PERIODO },
    // Baixar também o PDF do detalhamento (ele é consultado e lido de qualquer jeito).
    detalhamento: { type: "boolean" },
  },
  required: ["periodo"],
  additionalProperties: false,
} as const;

/**
 * DCTFWeb previdenciária. Os GET leem o banco; os POST chamam o Integra na hora (recibo é
 * consulta, guia é emissão; ambos cobrados). Nenhuma rota transmite declaração.
 */
export function rotasDctfweb(
  app: FastifyInstance,
  db: Db,
  integra?: ClienteIntegra,
  filaEnvio?: FilaEnvio,
) {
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

  /**
   * Junto do recibo: relatório da declaração completa (cobrado), lido e gravado no mês (valor
   * de cada origem). Nunca derruba o recibo: falha só fica no log. Devolve o PDF (ou null).
   */
  async function detalharMes(
    alvo: { cnpj: string; integra: ClienteIntegra },
    periodo: string,
    log: FastifyBaseLogger,
  ): Promise<Buffer | null> {
    try {
      const r = await consultarDeclaracaoCompletaDctfweb(alvo.integra, alvo.cnpj, periodo);
      if (!r.pdf) return null;
      const debitos = await lerPdfDeclaracaoCompletaDctfweb(r.pdf);
      if (debitos && debitos.length > 0) {
        await gravarDebitosDctfweb(db, alvo.cnpj, periodo, debitos);
      } else {
        log.warn("DCTFWeb: relatório da declaração completa sem débitos legíveis.");
      }
      return r.pdf;
    } catch (e) {
      log.warn(
        { erro: e instanceof Error ? mascararDocumentos(e.message).slice(0, 200) : "?" },
        "DCTFWeb: declaração completa falhou",
      );
      return null;
    }
  }

  // POST porque é cobrado: não pode ser disparado por prefetch ou robô.
  app.post<{ Params: { cnpj: string }; Body: { periodo: string; detalhamento?: boolean } }>(
    "/dctfweb/:cnpj/recibo",
    { schema: { params: paramsCliente, body: corpoPeriodoDetalhe } },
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
        // Com o recibo, o detalhamento (valor de cada origem); o PDF só vai se pedido.
        const detalhe = await detalharMes(alvo, periodo, req.log);
        return res.header("Cache-Control", "no-store").send({
          recibo: r.pdf.toString("base64"),
          detalhamento: req.body.detalhamento && detalhe ? detalhe.toString("base64") : null,
        } satisfies ReciboDctfweb);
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

  app.post<{
    Params: { cnpj: string };
    Body: { periodo: string; origens?: OrigemDctfweb[]; detalhamento?: boolean; enviar?: boolean };
  }>(
    "/dctfweb/:cnpj/guia",
    {
      schema: {
        params: paramsCliente,
        body: {
          type: "object",
          properties: {
            periodo: { type: "string", pattern: PERIODO },
            detalhamento: { type: "boolean" },
            // "Mandar pro cliente": o worker manda a guia pelo WhatsApp (sem emitir de novo).
            enviar: { type: "boolean" },
            // Sistemas de origem (idsSistemaOrigem). Ausente ou vazio = guia com tudo.
            origens: {
              type: "array",
              items: { type: "integer", enum: CODIGOS_ORIGEM_DCTFWEB },
              uniqueItems: true,
              maxItems: CODIGOS_ORIGEM_DCTFWEB.length,
            },
          },
          required: ["periodo"],
          additionalProperties: false,
        },
      },
    },
    async (req, res) => {
      const alvo = await preparar(req.params.cnpj, res);
      if (!alvo) return res;
      const { periodo } = req.body;
      const origens = req.body.origens ?? [];
      try {
        // Primeiro o recibo: sem ele o mês não foi declarado e a guia nem é pedida (não
        // gasta a emissão). Com ele, o mês fica como declarado e os dois PDFs voltam juntos.
        // Mês com recibo já gravado: não consulta de novo (é cobrado) e volta só a guia.
        let reciboPdf: Buffer | null = null;
        let detalhePdf: Buffer | null = null;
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
          detalhePdf = await detalharMes(alvo, periodo, req.log);
        }
        const r = await gerarGuiaDctfweb(alvo.integra, alvo.cnpj, periodo, origens);
        if (!r.pdf) {
          return erro(res, 422, {
            erro:
              r.avisos.map((a) => a.texto).join(" ") ||
              (origens.length > 0
                ? "A Receita não emitiu a guia: há débitos dessas origens no mês?"
                : "A Receita não emitiu a guia: a declaração do mês foi transmitida?"),
          });
        }
        // A API só devolve o PDF: número, vencimento e valores saem do texto dele. Se a
        // leitura falhar (layout novo), ficam nulos e a guia sai do mesmo jeito.
        const lido = await lerPdfGuiaDctfweb(r.pdf);
        const guiaId = await registrarGuia(db, {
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
            (lido && (lido.reciboDeclaracao || lido.itens.length > 0)) || origens.length > 0
              ? {
                  ...(lido ? { reciboDeclaracao: lido.reciboDeclaracao, itens: lido.itens } : {}),
                  // Sistemas de origem pedidos (guia separada); ausente = todas.
                  ...(origens.length > 0 ? { origens } : {}),
                }
              : null,
          origem: "painel",
          geradoPor: req.usuario?.id ?? null,
        });
        let envio: string | null = null;
        if (req.body.enviar) {
          envio = filaEnvio
            ? await filaEnvio
                .pedir({
                  cnpj: alvo.cnpj,
                  tipo: "dctfweb",
                  periodo,
                  pdf: r.pdf.toString("base64"),
                  guiaId,
                  total: lido?.total ?? null,
                  vencimento: lido?.vencimento ?? null,
                })
                .then(() => "na fila de envio")
                .catch(() => "fila de envio indisponível; não enviada")
            : "fila de envio desligada; não enviada";
        }
        // Os dois PDFs juntos (o painel baixa os dois).
        return res.header("Cache-Control", "no-store").send({
          recibo: reciboPdf ? reciboPdf.toString("base64") : null,
          guia: r.pdf.toString("base64"),
          detalhamento: req.body.detalhamento && detalhePdf ? detalhePdf.toString("base64") : null,
          envio,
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

  /**
   * Valores por sistema de origem do mês: relatório da declaração completa (CONSDECCOMPLETA33,
   * consulta cobrada). Só para mês com recibo gravado. Guarda os débitos no mês e devolve o
   * saldo a pagar de cada origem.
   */
  app.post<{ Params: { cnpj: string }; Body: { periodo: string } }>(
    "/dctfweb/:cnpj/declaracao",
    { schema: { params: paramsCliente, body: corpoPeriodo } },
    async (req, res) => {
      const alvo = await preparar(req.params.cnpj, res);
      if (!alvo) return res;
      const { periodo } = req.body;
      if (!(await mesDctfwebDeclarado(db, alvo.cnpj, periodo))) {
        return erro(res, 422, {
          erro: "Mês sem recibo gravado: consulte o Recibo antes de ver os valores por origem.",
        });
      }
      try {
        const r = await consultarDeclaracaoCompletaDctfweb(alvo.integra, alvo.cnpj, periodo);
        if (!r.pdf) {
          return erro(res, 422, {
            erro:
              r.avisos.map((a) => a.texto).join(" ") ||
              "A Receita não devolveu o relatório da declaração.",
          });
        }
        const debitos = await lerPdfDeclaracaoCompletaDctfweb(r.pdf);
        if (!debitos || debitos.length === 0) {
          return erro(res, 422, {
            erro: "Não consegui ler os débitos do relatório (layout novo?).",
          });
        }
        await gravarDebitosDctfweb(db, alvo.cnpj, periodo, debitos);
        return { saldoPorOrigem: saldoPorOrigemDctfweb(debitos) };
      } catch (e) {
        if (ehSemProcuracao(e)) return erro(res, 422, { erro: AVISO_DCTFWEB_SEM_PROCURACAO });
        return responderErroIntegra(res, e);
      }
    },
  );

  /**
   * Transmite a declaração em andamento do mês (ato oficial). Só admin e só com o CNPJ do
   * cliente digitado em `confirmacao`. Baixa o XML, assina com o e-CNPJ do escritório e envia.
   */
  app.post<{ Params: { cnpj: string }; Body: { periodo: string; confirmacao: string } }>(
    "/dctfweb/:cnpj/transmitir",
    {
      schema: {
        params: paramsCliente,
        body: {
          type: "object",
          properties: {
            periodo: { type: "string", pattern: PERIODO },
            confirmacao: { type: "string", maxLength: 18 },
          },
          required: ["periodo", "confirmacao"],
          additionalProperties: false,
        },
      },
    },
    async (req, res) => {
      // Fecha por padrão: sem usuário logado (servidor montado sem login) também não transmite.
      if (!req.usuario?.admin) {
        return erro(res, 403, { erro: "Só administrador transmite a DCTFWeb." });
      }
      const alvo = await preparar(req.params.cnpj, res);
      if (!alvo) return res;
      if (limparCnpj(req.body.confirmacao) !== alvo.cnpj) {
        return erro(res, 422, { erro: "Digite o CNPJ do cliente para confirmar a transmissão." });
      }
      const cert = await alvo.integra.certificado?.().catch(() => null);
      if (!cert) {
        return erro(res, 503, { erro: "Certificado do escritório indisponível para assinar." });
      }
      try {
        const r = await transmitirDeclaracaoDctfweb(
          alvo.integra,
          alvo.cnpj,
          req.body.periodo,
          (xml) => assinarXmlDctfweb(xml, cert.pfx, cert.senha),
        );
        req.log.info({ periodo: req.body.periodo }, "DCTFWeb transmitida");
        return {
          numeroRecibo: r.numeroRecibo,
          mensagem: r.avisos.map((a) => a.texto).join(" ") || null,
        };
      } catch (e) {
        if (ehSemProcuracao(e)) return erro(res, 422, { erro: AVISO_DCTFWEB_SEM_PROCURACAO });
        return responderErroIntegra(res, e);
      }
    },
  );
}
