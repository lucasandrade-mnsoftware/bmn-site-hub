/**
 * Notas do Q-Drive (Zen) → linhas do banco. Só conversão.
 * NF-e, NFC-e e CT-e vão para `documentos_fiscais`; NFS-e para `nfse_zen`.
 */
import type { NovaNfseZen, NovoDocumentoFiscal } from "@zen/db";
import type { Cte, Nfce, Nfe, NfseZen } from "@zen/zen-client";

/** Modelos de `documentos_fiscais`. */
export type Modelo = "nfe" | "nfce" | "cte";
/** O que o sync:notas sabe buscar. */
export const MODELOS = ["nfe", "nfce", "cte", "nfse"] as const;
export type ModeloSync = (typeof MODELOS)[number];

/** Campos comuns aos três modelos (mapearDocumento do zen-client). */
function base(modelo: Modelo, d: Nfe | Nfce | Cte): NovoDocumentoFiscal {
  return {
    cliente: d.cliente,
    chave: d.chave,
    modelo,
    zenId: d.id,
    serie: d.serie,
    numero: d.numero,
    emitenteNome: d.emitente.nome.trim(),
    emitenteDocumento: d.emitente.documento,
    destinatarioNome: d.destinatario.nome?.trim() || null,
    destinatarioDocumento: d.destinatario.documento,
    valor: d.valor,
    dataEmissao: d.dataEmissao,
    dataEntrada: d.dataEntrada,
    cancelada: d.cancelada,
    movimento: d.movimento,
    arquivoId: d.arquivoId,
  };
}

export function nfeParaLinha(n: Nfe): NovoDocumentoFiscal {
  return {
    ...base("nfe", n),
    manifestacao: n.manifestacao,
    operacaoId: n.operacao?.id ?? null,
    operacaoNome: n.operacao?.nome ?? null,
    observacoes: n.observacoes,
  };
}

export function nfceParaLinha(n: Nfce): NovoDocumentoFiscal {
  return base("nfce", n);
}

export function cteParaLinha(c: Cte): NovoDocumentoFiscal {
  return {
    ...base("cte", c),
    ufInicio: c.ufInicio,
    ufFim: c.ufFim,
    placas: c.placas,
    finalidade: c.finalidade,
  };
}

/**
 * NFS-e do cliente consultado. O `Type` do Zen diz o papel do cliente; conferimos que o
 * CNPJ dele está mesmo nesse lado da nota (se não estiver, o formato mudou: falha).
 */
export function nfseParaLinha(cliente: string, n: NfseZen): NovaNfseZen {
  const lado = n.papel === "prestador" ? n.prestador.documento : n.tomador.documento;
  if (lado !== cliente) {
    throw new Error(`NFS-e ${n.id}: o cliente consultado não aparece como ${n.papel}.`);
  }
  return {
    cliente,
    zenId: n.id,
    numero: n.numero,
    papel: n.papel,
    prestadorNome: n.prestador.nome,
    prestadorDocumento: n.prestador.documento,
    tomadorNome: n.tomador.nome,
    tomadorDocumento: n.tomador.documento,
    dataEmissao: n.dataEmissao,
    competencia: n.competencia,
    valorLiquido: n.valorLiquido,
    municipio: n.municipio,
    xmlPadraoId: n.xmlPadraoId,
    xmlOriginalId: n.xmlOriginalId,
    pdfId: n.pdfId,
    cancelada: n.cancelada,
  };
}

/**
 * Uma linha por cliente + chave (a chave primária). Se o Zen repetir o registro (ex.: a
 * mesma nota em duas páginas), fica a última; o upsert não aceita a mesma linha duas vezes.
 */
export function semRepetidos(linhas: NovoDocumentoFiscal[]): NovoDocumentoFiscal[] {
  const porChave = new Map<string, NovoDocumentoFiscal>();
  for (const l of linhas) porChave.set(`${l.cliente}|${l.chave}`, l);
  return [...porChave.values()];
}

/**
 * Divide o período em meses de calendário (AAAA-MM-DD, inclusive), para cada consulta ao
 * Q-Drive ficar pequena e o progresso aparecer mês a mês.
 */
export function mesesDoPeriodo(inicio: string, fim: string): { inicio: string; fim: string }[] {
  if (inicio > fim) throw new Error("A data inicial é posterior à final.");
  const janelas: { inicio: string; fim: string }[] = [];
  let atual = inicio;
  while (atual <= fim) {
    const ano = Number(atual.slice(0, 4));
    const mes = Number(atual.slice(5, 7));
    // Dia 0 do mês seguinte = último dia deste mês (Date.UTC aceita mês 12 → janeiro).
    const ultimo = new Date(Date.UTC(ano, mes, 0)).toISOString().slice(0, 10);
    janelas.push({ inicio: atual, fim: ultimo < fim ? ultimo : fim });
    atual = new Date(Date.UTC(ano, mes, 1)).toISOString().slice(0, 10);
  }
  return janelas;
}
