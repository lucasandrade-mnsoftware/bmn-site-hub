/**
 * NFS-e do ADN → linhas do banco. Só conversão: nada de rede nem de banco aqui.
 */
import type { NovaNfse, NovoNfseEvento } from "@zen/db";
import {
  type DocumentoNfse,
  type EventoNfse,
  lerEventoNfse,
  lerNfse,
  type Nfse,
  raizXml,
} from "@zen/dfe-client";

type Papel = NovaNfse["papel"];

/**
 * Quem, entre as partes da nota, é o cliente consultado. O ADN consulta pela raiz do
 * CNPJ, então a nota pode ser de uma filial: nesse caso o registro fica com a filial.
 */
export function papelDoCliente(consultado: string, n: Nfse): { cliente: string; papel: Papel } {
  const partes: [Papel, string | null][] = [
    ["prestador", n.prestador.documento],
    ["tomador", n.tomador?.documento ?? null],
    ["intermediario", n.intermediario?.documento ?? null],
  ];
  const exato = partes.find(([, doc]) => doc === consultado);
  if (exato) return { cliente: consultado, papel: exato[0] };

  if (consultado.length === 14) {
    const raiz = consultado.slice(0, 8);
    for (const [papel, doc] of partes) {
      if (doc?.length === 14 && doc.slice(0, 8) === raiz) return { cliente: doc, papel };
    }
  }
  throw new Error("o documento consultado não aparece entre prestador, tomador e intermediário");
}

export function nfseParaLinha(consultado: string, nsu: number, xml: string, n: Nfse): NovaNfse {
  const { cliente, papel } = papelDoCliente(consultado, n);
  return {
    cliente,
    chave: n.chave,
    papel,
    numero: n.numero,
    situacao: n.situacao,
    serieDps: n.dps.serie,
    numeroDps: n.dps.numero,
    dataEmissao: new Date(n.dataEmissao),
    dataProcessamento: new Date(n.dataProcessamento),
    competencia: n.competencia,
    prestadorDocumento: n.prestador.documento,
    prestadorNome: n.prestador.nome,
    tomadorDocumento: n.tomador?.documento ?? null,
    tomadorNome: n.tomador?.nome ?? null,
    intermediarioDocumento: n.intermediario?.documento ?? null,
    intermediarioNome: n.intermediario?.nome ?? null,
    codigoServico: n.servico.codigoNacional,
    descricaoCodigoServico: n.servico.descricaoNacional,
    descricaoServico: n.servico.descricao,
    municipioPrestacao: n.servico.municipioPrestacao,
    municipioIncidencia: n.servico.municipioIncidencia,
    valorServico: n.valores.servico,
    valorLiquido: n.valores.liquido,
    baseCalculo: n.valores.baseCalculo,
    aliquota: n.valores.aliquota,
    valorIss: n.valores.iss,
    valorRetencoes: n.valores.retencoes,
    tributacaoIss: n.tributacaoIss,
    issRetido: n.issRetido,
    simplesNacional: n.simplesNacional,
    nsu,
    xml,
  };
}

export function eventoParaLinha(nsu: number, xml: string, e: EventoNfse): NovoNfseEvento {
  return {
    chave: e.chave,
    tipo: e.tipo,
    sequencia: e.sequencia,
    dataEvento: new Date(e.dataEvento),
    dataProcessamento: new Date(e.dataProcessamento),
    autor: e.autor,
    descricao: e.descricao,
    motivo: e.motivo,
    cancela: e.cancela,
    nsu,
    xml,
  };
}

/** Erro do zod vira "caminho: código; ..." (sem valores); os demais, a mensagem. */
function resumirErro(erro: unknown): string {
  if (erro instanceof Error && "issues" in erro && Array.isArray(erro.issues)) {
    return (erro.issues as { path: PropertyKey[]; code: string }[])
      .map((i) => `${i.path.map(String).join(".")}: ${i.code}`)
      .join("; ");
  }
  return erro instanceof Error ? erro.message : String(erro);
}

export type LoteNfse = { notas: NovaNfse[]; eventos: NovoNfseEvento[] };

/**
 * Converte um lote do ADN. O tipo vem da raiz do XML (NFSe ou evento), não do
 * TipoDocumento. Um documento que não se lê derruba o lote inteiro, de propósito:
 * o cursor não avança e nada fica para trás em silêncio.
 * Se a mesma nota ou evento vier duas vezes, fica a versão de maior NSU.
 */
export function converterLoteNfse(consultado: string, documentos: DocumentoNfse[]): LoteNfse {
  const notas = new Map<string, NovaNfse>();
  const eventos = new Map<string, NovoNfseEvento>();

  for (const doc of [...documentos].sort((a, b) => a.nsu - b.nsu)) {
    try {
      const raiz = raizXml(doc.xml);
      if (raiz === "NFSe") {
        const linha = nfseParaLinha(consultado, doc.nsu, doc.xml, lerNfse(doc.xml));
        notas.set(`${linha.cliente}|${linha.chave}`, linha);
      } else if (raiz === "evento") {
        const linha = eventoParaLinha(doc.nsu, doc.xml, lerEventoNfse(doc.xml));
        eventos.set(`${linha.chave}|${linha.tipo}|${linha.sequencia}`, linha);
      } else {
        throw new Error(`raiz inesperada: ${raiz ?? "(vazia)"}`);
      }
    } catch (erro) {
      // Só o NSU na mensagem: chave e nomes são dados de cliente.
      throw new Error(`NFS-e NSU ${doc.nsu}: ${resumirErro(erro)}`, { cause: erro });
    }
  }
  return { notas: [...notas.values()], eventos: [...eventos.values()] };
}
