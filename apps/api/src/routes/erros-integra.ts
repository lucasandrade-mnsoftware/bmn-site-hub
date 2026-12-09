import { DfeError } from "@zen/dfe-client";
import type { RespostaErroIntegra } from "@zen/shared";
import type { FastifyReply } from "fastify";

export const erro = (res: FastifyReply, status: number, corpo: RespostaErroIntegra) =>
  res.code(status).send(corpo);

/** Erro do Integra para a tela: a mensagem do DfeError já vem sem números de documento. */
export function responderErroIntegra(res: FastifyReply, e: unknown) {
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

/** Resposta de PDF para download. */
export function enviarPdf(res: FastifyReply, nome: string, pdf: Buffer) {
  return res
    .type("application/pdf")
    .header("Content-Disposition", `attachment; filename="${nome}"`)
    .header("Cache-Control", "no-store")
    .send(pdf);
}

export const INTEGRA_NAO_CONFIGURADO: RespostaErroIntegra = {
  erro: "Integra Contador não configurado: defina as variáveis INTEGRA_* no .env.",
};
