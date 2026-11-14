/**
 * Ponto único de acesso aos dados do dashboard.
 *
 * Hoje devolve os DADOS DE EXEMPLO. Quando o apps/api existir, troque o corpo de cada
 * função por uma chamada à API (fetch no Server Component) — as páginas não mudam,
 * porque só dependem destas assinaturas e dos tipos em ./tipos.
 */
import {
  CERTIDOES_EXEMPLO,
  CLIENTES_EXEMPLO,
  NOTAS_EXEMPLO,
  ORIGEM_EXEMPLO,
} from "./dados-exemplo";
import type { Certidao, Cliente, DocumentoFiscal, Origem } from "./tipos";

export async function obterOrigem(): Promise<Origem> {
  return ORIGEM_EXEMPLO;
}

export async function listarClientes(): Promise<Cliente[]> {
  return CLIENTES_EXEMPLO;
}

export async function listarCertidoes(): Promise<Certidao[]> {
  return CERTIDOES_EXEMPLO;
}

/** Notas mais recentes primeiro. */
export async function listarNotas(): Promise<DocumentoFiscal[]> {
  return NOTAS_EXEMPLO;
}
