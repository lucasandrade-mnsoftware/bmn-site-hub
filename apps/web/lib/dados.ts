/**
 * Ponto único de acesso aos dados do dashboard.
 *
 * Hoje devolve os DADOS DE EXEMPLO. Quando o apps/api existir, troque o corpo de cada
 * função por uma chamada à API (fetch no Server Component) — as páginas não mudam,
 * porque só dependem destas assinaturas e dos tipos em ./tipos.
 */

import { buscarApi } from "./api";
import {
  CERTIDOES_EXEMPLO,
  CLIENTES_EXEMPLO,
  NOTAS_EXEMPLO,
  ORIGEM_EXEMPLO,
} from "./dados-exemplo";
import type {
  Certidao,
  Cliente,
  DocumentoFiscal,
  NfseResumo,
  Origem,
  ParcelamentoResumo,
  ParcelamentosDoCliente,
} from "./tipos";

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

/** NFS-e reais, do banco (via apps/api). Mais recentes primeiro. */
export async function listarNfse(): Promise<NfseResumo[]> {
  return buscarApi<NfseResumo[]>("/nfse");
}

/** Parcelamentos do Simples Nacional e do MEI (Integra Contador), do banco. Ativos primeiro. */
export async function listarParcelamentos(): Promise<ParcelamentoResumo[]> {
  return buscarApi<ParcelamentoResumo[]>("/parcelamentos");
}

/** Parcelamentos de um cliente, com pagamentos e débitos. null se não houver nenhum. */
export async function parcelamentosDoCliente(cnpj: string): Promise<ParcelamentosDoCliente | null> {
  try {
    return await buscarApi<ParcelamentosDoCliente>(`/parcelamentos/${encodeURIComponent(cnpj)}`);
  } catch (erro) {
    if (erro instanceof Error && /respondeu 404/.test(erro.message)) return null;
    throw erro;
  }
}
