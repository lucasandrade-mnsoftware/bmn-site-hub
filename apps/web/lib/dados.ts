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
  Atribuicao,
  Certidao,
  Cliente,
  ClienteCadastro,
  ClienteLista,
  Colaborador,
  DocumentoFiscal,
  NfseResumo,
  Origem,
  PainelTarefas,
  ParcelamentoResumo,
  ParcelamentosDoCliente,
  QuadroSimples,
  ServicoCatalogo,
  SimplesDoCliente,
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

/** Simples Nacional: quadro do ano (sem ano, o mais recente consultado pelo sync). */
export async function quadroSimples(ano?: number): Promise<QuadroSimples> {
  return buscarApi<QuadroSimples>(ano ? `/simples?ano=${ano}` : "/simples");
}

/** Declarações e DAS de um cliente num ano. null se o cliente (ou o ano) não foi consultado. */
export async function simplesDoCliente(
  cnpj: string,
  ano?: number,
): Promise<SimplesDoCliente | null> {
  const caminho = `/simples/${encodeURIComponent(cnpj)}${ano ? `?ano=${ano}` : ""}`;
  try {
    return await buscarApi<SimplesDoCliente>(caminho);
  } catch (erro) {
    if (erro instanceof Error && /respondeu 404/.test(erro.message)) return null;
    throw erro;
  }
}

/** Tarefas da competência (sem competência: a mais recente com tarefas). */
export async function painelTarefas(competencia?: string): Promise<PainelTarefas> {
  return buscarApi<PainelTarefas>(competencia ? `/tarefas?competencia=${competencia}` : "/tarefas");
}

export async function listarEquipe(): Promise<Colaborador[]> {
  return buscarApi<Colaborador[]>("/equipe");
}

export async function listarServicos(): Promise<ServicoCatalogo[]> {
  return buscarApi<ServicoCatalogo[]>("/servicos");
}

/** Cadastro real de clientes (painel; o Zen só completa o que está vazio). Ativos primeiro. */
export async function listarClientesCadastrados(): Promise<ClienteLista[]> {
  return buscarApi<ClienteLista[]>("/clientes");
}

/** Ficha completa de um cliente. null se não estiver no cadastro. */
export async function obterCliente(cnpj: string): Promise<ClienteCadastro | null> {
  try {
    return await buscarApi<ClienteCadastro>(`/clientes/${encodeURIComponent(cnpj)}`);
  } catch (erro) {
    if (erro instanceof Error && /respondeu (404|400)/.test(erro.message)) return null;
    throw erro;
  }
}

export async function listarAtribuicoes(): Promise<Atribuicao[]> {
  return buscarApi<Atribuicao[]>("/atribuicoes");
}
