/**
 * Certidão federal (RFB/PGFN) do cliente pela Consulta CND do SERPRO, na sincronização do
 * cadastro (1 consulta, cobrada). Grava em `cnd_federais` com o PDF.
 */
import { type Db, gravarCndFederal } from "@zen/db";
import { type ClienteCnd, mascararDocumentos } from "@zen/dfe-client";
import type { ResumoSincronizacao } from "@zen/shared";

type ResumoCnd = NonNullable<ResumoSincronizacao["cnd"]>;

export async function sincronizarCndCliente(
  db: Db,
  cnd: ClienteCnd,
  cnpj: string,
): Promise<ResumoCnd> {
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
    return { situacao: r.situacao, validaAte: r.validaAte ?? undefined };
  } catch (e) {
    return {
      situacao: "falhou",
      erro: mascararDocumentos((e as Error).message).slice(0, 200),
    };
  }
}
