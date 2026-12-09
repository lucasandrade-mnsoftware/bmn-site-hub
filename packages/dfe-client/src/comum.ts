import { gunzipSync } from "node:zlib";
import { limparCnpj, limparCpf, validarCnpj, validarCpf } from "@zen/shared";
import { XMLParser } from "fast-xml-parser";

/** Quem tem interesse nos documentos: o CNPJ (ou CPF) que aparece neles. */
export type Interessado = { cnpj: string } | { cpf: string };

/** Valida e tira a máscara. CNPJ alfanumérico é aceito (NT 2014.002 v1.40). */
export function documentoDoInteressado(interessado: Interessado): {
  tipo: "CNPJ" | "CPF";
  valor: string;
} {
  if ("cnpj" in interessado) {
    if (!validarCnpj(interessado.cnpj)) throw new Error("CNPJ do interessado inválido.");
    return { tipo: "CNPJ", valor: limparCnpj(interessado.cnpj) };
  }
  if (!validarCpf(interessado.cpf)) throw new Error("CPF do interessado inválido.");
  return { tipo: "CPF", valor: limparCpf(interessado.cpf) };
}

/**
 * Leitor de XML. Mantém todo valor como texto (NSU, chave e CNPJ têm zeros à
 * esquerda), tira os prefixos de namespace e põe atributos em "@nome".
 */
export const leitorXml = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: "@",
  removeNSPrefix: true,
  parseTagValue: false,
  parseAttributeValue: false,
  trimValues: true,
  isArray: (nome) => nome === "docZip",
});

/**
 * Lê o XML e remove os elementos marcados com xsi:nil="true" (ex.: <cLocIncid xsi:nil="true"/>
 * nas NFS-e de não incidência), como se não existissem. Assim o schema trata como ausente.
 */
export function lerXml(xml: string): unknown {
  return semNil(leitorXml.parse(xml));
}

function semNil(valor: unknown): unknown {
  if (Array.isArray(valor)) return valor.map(semNil);
  if (valor === null || typeof valor !== "object") return valor;
  const saida: Record<string, unknown> = {};
  for (const [chave, filho] of Object.entries(valor)) {
    const ehNil =
      filho !== null &&
      typeof filho === "object" &&
      !Array.isArray(filho) &&
      (filho as Record<string, unknown>)["@nil"] === "true";
    if (!ehNil) saida[chave] = semNil(filho);
  }
  return saida;
}

/** Escapa texto para dentro de um elemento XML. */
export function escaparXml(texto: string): string {
  return texto
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

/**
 * Base64 de um gzip → texto. SEFAZ (docZip) e ADN (ArquivoXml) compactam cada
 * documento assim. Se não houver a assinatura do gzip, o conteúdo veio sem compactar.
 */
export function descompactar(base64: string): string {
  const bytes = Buffer.from(base64, "base64");
  const gzip = bytes[0] === 0x1f && bytes[1] === 0x8b;
  return (gzip ? gunzipSync(bytes) : bytes).toString("utf8");
}

/** Esconde sequências de 11+ dígitos (CPF, CNPJ, chave) em mensagens que podem ir para log. */
export function mascararDocumentos(texto: string): string {
  return texto.replace(/\d{11,}/g, "<doc>");
}

/** Códigos IBGE das UFs, usados em cUFAutor. */
export const CODIGO_UF = {
  RO: 11,
  AC: 12,
  AM: 13,
  RR: 14,
  PA: 15,
  AP: 16,
  TO: 17,
  MA: 21,
  PI: 22,
  CE: 23,
  RN: 24,
  PB: 25,
  PE: 26,
  AL: 27,
  SE: 28,
  BA: 29,
  MG: 31,
  ES: 32,
  RJ: 33,
  SP: 35,
  PR: 41,
  SC: 42,
  RS: 43,
  MS: 50,
  MT: 51,
  GO: 52,
  DF: 53,
} as const;

export type Uf = keyof typeof CODIGO_UF;
