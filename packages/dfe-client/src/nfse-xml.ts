/**
 * Leitura dos XMLs da NFS-e Padrão Nacional (NFSe e evento) para tipos normalizados.
 *
 * Campos conferidos com 48 NFS-e e 2 eventos reais baixados do ADN (nov/2026), só
 * pela estrutura (o probe não imprime valores). Os opcionais aqui são os que o
 * leiaute permite omitir e que vieram ausentes em parte das notas.
 *
 * Schema estrito de propósito: um formato inesperado deve falhar, não passar em silêncio.
 */
import { z } from "zod";
import { lerXml } from "./comum.ts";

const texto = z.string().min(1);
const digitos = (n: number) => z.string().regex(new RegExp(`^\\d{${n}}$`));
const inteiro = z
  .string()
  .regex(/^\d+$/)
  .transform(Number)
  .refine(Number.isSafeInteger, "número grande demais");
const decimal = z
  .string()
  .regex(/^-?\d+(\.\d+)?$/)
  .transform(Number);
const dataHora = z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}/);
const data = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const municipio = digitos(7);

/** Pessoa identificada por CNPJ, CPF ou NIF (estrangeiro); pode vir sem nenhum. */
const pessoaSchema = z.object({
  CNPJ: z
    .string()
    .regex(/^[0-9A-Z]{12}\d{2}$/)
    .optional(),
  CPF: digitos(11).optional(),
  NIF: texto.optional(),
  xNome: texto.optional(),
  IM: texto.optional(),
});

const documentoDe = (p: z.output<typeof pessoaSchema> | undefined) => p?.CNPJ ?? p?.CPF ?? null;

/** Leiaute: 1 prestador, 2 tomador, 3 intermediário. */
const QUEM_EMITIU = { "1": "prestador", "2": "tomador", "3": "intermediario" } as const;

/**
 * tpRetISSQN: 1 não retido, 2 retido pelo tomador, 3 retido pelo intermediário.
 * tribISSQN: 1 tributável, 2 imunidade, 3 exportação, 4 não incidência.
 * opSimpNac: 1 não optante, 2 MEI, 3 ME/EPP.
 */
const infDpsSchema = z.object({
  tpAmb: z.enum(["1", "2"]),
  dhEmi: dataHora,
  serie: texto,
  nDPS: z.string().regex(/^\d{1,15}$/),
  dCompet: data,
  tpEmit: z.enum(["1", "2", "3"]),
  cLocEmi: municipio,
  prest: pessoaSchema.extend({
    regTrib: z.object({
      opSimpNac: z.enum(["1", "2", "3"]),
      regEspTrib: z.string().regex(/^\d$/),
    }),
  }),
  toma: pessoaSchema.optional(),
  interm: pessoaSchema.optional(),
  serv: z.object({
    locPrest: z.object({ cLocPrestacao: municipio.optional(), cPaisPrestacao: texto.optional() }),
    cServ: z.object({
      cTribNac: digitos(6),
      cTribMun: texto.optional(),
      xDescServ: texto,
      cNBS: texto.optional(),
    }),
  }),
  valores: z.object({
    vServPrest: z.object({ vServ: decimal }),
    trib: z.object({
      tribMun: z.object({
        tribISSQN: z.enum(["1", "2", "3", "4"]),
        tpRetISSQN: z.enum(["1", "2", "3"]).optional(),
        pAliq: decimal.optional(),
      }),
    }),
  }),
});

const nfseSchema = z.object({
  NFSe: z.object({
    infNFSe: z.object({
      "@Id": z.string().regex(/^NFS\d{50}$/),
      xLocEmi: texto,
      xLocPrestacao: texto.optional(),
      nNFSe: inteiro,
      cLocIncid: municipio.optional(),
      xLocIncid: texto.optional(),
      xTribNac: texto,
      cStat: digitos(3).transform(Number),
      dhProc: dataHora,
      emit: pessoaSchema.extend({
        xNome: texto,
        enderNac: z.object({ cMun: municipio, UF: z.string().regex(/^[A-Z]{2}$/) }).partial(),
      }),
      valores: z.object({
        vBC: decimal.optional(),
        pAliqAplic: decimal.optional(),
        vISSQN: decimal.optional(),
        vTotalRet: decimal.optional(),
        vLiq: decimal,
      }),
      DPS: z.object({ infDPS: infDpsSchema }),
    }),
  }),
});

export type Nfse = {
  /** 50 dígitos. */
  chave: string;
  numero: number;
  /** cStat da NFS-e (100 = gerada). */
  situacao: number;
  ambiente: "producao" | "homologacao";
  emitidaPor: "prestador" | "tomador" | "intermediario";
  dataEmissao: string;
  dataProcessamento: string;
  competencia: string;
  dps: { serie: string; numero: string };
  prestador: {
    documento: string | null;
    nome: string | null;
    inscricaoMunicipal: string | null;
    municipio: string | null;
    uf: string | null;
  };
  tomador: { documento: string | null; nome: string | null } | null;
  intermediario: { documento: string | null; nome: string | null } | null;
  servico: {
    codigoNacional: string;
    descricaoNacional: string;
    codigoMunicipal: string | null;
    nbs: string | null;
    descricao: string;
    municipioEmissao: string;
    municipioPrestacao: string | null;
    nomeMunicipioPrestacao: string | null;
    municipioIncidencia: string | null;
    nomeMunicipioIncidencia: string | null;
  };
  valores: {
    servico: number;
    liquido: number;
    baseCalculo: number | null;
    aliquota: number | null;
    iss: number | null;
    retencoes: number | null;
  };
  tributacaoIss: "tributavel" | "imunidade" | "exportacao" | "nao-incidencia";
  issRetido: boolean;
  simplesNacional: "nao-optante" | "mei" | "me-epp";
};

const TRIBUTACAO = {
  "1": "tributavel",
  "2": "imunidade",
  "3": "exportacao",
  "4": "nao-incidencia",
} as const;
const SIMPLES = { "1": "nao-optante", "2": "mei", "3": "me-epp" } as const;

/** Raiz do XML depois de tirar prefixos de namespace. */
export function raizXml(xml: string): string | undefined {
  return Object.keys(lerXml(xml) as object).find((k) => k !== "?xml");
}

export function lerNfse(xml: string): Nfse {
  const n = nfseSchema.parse(lerXml(xml)).NFSe.infNFSe;
  const d = n.DPS.infDPS;
  const prestadorDoc = documentoDe(d.prest);
  const emitEhPrestador = documentoDe(n.emit) === prestadorDoc;
  const parte = (p: z.output<typeof pessoaSchema> | undefined) =>
    p ? { documento: documentoDe(p), nome: p.xNome ?? null } : null;

  return {
    chave: n["@Id"].slice(3),
    numero: n.nNFSe,
    situacao: n.cStat,
    ambiente: d.tpAmb === "1" ? "producao" : "homologacao",
    emitidaPor: QUEM_EMITIU[d.tpEmit],
    dataEmissao: d.dhEmi,
    dataProcessamento: n.dhProc,
    competencia: d.dCompet,
    dps: { serie: d.serie, numero: d.nDPS },
    prestador: {
      documento: prestadorDoc,
      // Nas notas vistas (todas emitidas pelo prestador) o nome só vem no grupo emit.
      // Só usamos o emit quando ele é o próprio prestador.
      nome: d.prest.xNome ?? (emitEhPrestador ? n.emit.xNome : null),
      inscricaoMunicipal: d.prest.IM ?? (emitEhPrestador ? (n.emit.IM ?? null) : null),
      municipio: emitEhPrestador ? (n.emit.enderNac.cMun ?? null) : null,
      uf: emitEhPrestador ? (n.emit.enderNac.UF ?? null) : null,
    },
    tomador: parte(d.toma),
    intermediario: parte(d.interm),
    servico: {
      codigoNacional: d.serv.cServ.cTribNac,
      descricaoNacional: n.xTribNac,
      codigoMunicipal: d.serv.cServ.cTribMun ?? null,
      nbs: d.serv.cServ.cNBS ?? null,
      descricao: d.serv.cServ.xDescServ,
      municipioEmissao: d.cLocEmi,
      municipioPrestacao: d.serv.locPrest.cLocPrestacao ?? null,
      nomeMunicipioPrestacao: n.xLocPrestacao ?? null,
      municipioIncidencia: n.cLocIncid ?? null,
      nomeMunicipioIncidencia: n.xLocIncid ?? null,
    },
    valores: {
      servico: d.valores.vServPrest.vServ,
      liquido: n.valores.vLiq,
      baseCalculo: n.valores.vBC ?? null,
      aliquota: n.valores.pAliqAplic ?? d.valores.trib.tribMun.pAliq ?? null,
      iss: n.valores.vISSQN ?? null,
      retencoes: n.valores.vTotalRet ?? null,
    },
    tributacaoIss: TRIBUTACAO[d.valores.trib.tribMun.tribISSQN],
    issRetido: (d.valores.trib.tribMun.tpRetISSQN ?? "1") !== "1",
    simplesNacional: SIMPLES[d.prest.regTrib.opSimpNac],
  };
}

// ---------------------------------------------------------------------------
// Eventos
// ---------------------------------------------------------------------------

/**
 * Eventos que cancelam a NFS-e (leiaute de eventos do Sistema Nacional):
 * 101101 cancelamento, 105102 cancelamento por substituição,
 * 105104 cancelamento deferido por análise fiscal, 305101 cancelamento por ofício.
 * Só o 101101 foi visto até agora.
 */
export const EVENTOS_DE_CANCELAMENTO = new Set(["101101", "105102", "105104", "305101"]);

const detalheEventoSchema = z.object({
  xDesc: texto.optional(),
  cMotivo: texto.optional(),
  xMotivo: texto.optional(),
});

const eventoSchema = z.object({
  evento: z.object({
    infEvento: z.object({
      dhProc: dataHora,
      nSeqEvento: inteiro,
      pedRegEvento: z.object({
        infPedReg: z
          .object({
            chNFSe: digitos(50),
            dhEvento: dataHora,
            CNPJAutor: z
              .string()
              .regex(/^[0-9A-Z]{12}\d{2}$/)
              .optional(),
            CPFAutor: digitos(11).optional(),
          })
          .catchall(z.unknown()),
      }),
    }),
  }),
});

export type EventoNfse = {
  chave: string;
  /** Código do evento, ex.: "101101". */
  tipo: string;
  sequencia: number;
  dataEvento: string;
  dataProcessamento: string;
  autor: string | null;
  descricao: string | null;
  motivo: string | null;
  cancela: boolean;
};

export function lerEventoNfse(xml: string): EventoNfse {
  const ev = eventoSchema.parse(lerXml(xml)).evento.infEvento;
  const ped = ev.pedRegEvento.infPedReg;

  // O detalhe vem num elemento com o código do evento: <e101101>...</e101101>.
  const grupos = Object.keys(ped).filter((k) => /^e\d{6}$/.test(k));
  const [grupo] = grupos;
  if (grupos.length !== 1 || !grupo) {
    throw new Error(`Evento de NFS-e sem um único grupo de tipo (achados: ${grupos.length}).`);
  }
  const detalhe = detalheEventoSchema.parse(ped[grupo]);
  const tipo = grupo.slice(1);

  return {
    chave: ped.chNFSe,
    tipo,
    sequencia: ev.nSeqEvento,
    dataEvento: ped.dhEvento,
    dataProcessamento: ev.dhProc,
    autor: ped.CNPJAutor ?? ped.CPFAutor ?? null,
    descricao: detalhe.xDesc ?? null,
    motivo: detalhe.xMotivo ?? null,
    cancela: EVENTOS_DE_CANCELAMENTO.has(tipo),
  };
}
