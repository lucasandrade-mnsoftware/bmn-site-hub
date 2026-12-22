/**
 * Ponto único de acesso aos dados do dashboard.
 *
 * Tudo vem do apps/api (fetch no Server Component); as páginas só dependem destas
 * assinaturas e dos tipos em ./tipos.
 */

import { buscarApi } from "./api";
import type {
  Atribuicao,
  CertidaoCliente,
  CertificadoResumo,
  ClienteCadastro,
  ClienteDctfweb,
  ClienteFgts,
  ClienteLista,
  ClienteMei,
  CndFederal,
  Colaborador,
  DctfwebDoCliente,
  DetalheParcelamentoPgfn,
  FaturamentoNotas,
  FgtsDoCliente,
  MeiDoCliente,
  NotaResumo,
  PainelNfse,
  PainelNotas,
  PainelTarefas,
  ParcelamentoPgfn,
  ParcelamentoResumo,
  ParcelamentosDoCliente,
  QuadroSimples,
  ServicoCatalogo,
  SimplesDoCliente,
  SincronizacaoCliente,
  UsuarioPainel,
  VisaoGeral,
} from "./tipos";

/** NF-e, NFC-e ou CT-e de um mês (sem mês: o mais recente com notas), do banco via apps/api. */
export async function painelNotas(
  modelo: NotaResumo["modelo"],
  mes?: string,
): Promise<PainelNotas> {
  return buscarApi<PainelNotas>(`/notas?modelo=${modelo}${mes ? `&mes=${mes}` : ""}`);
}

/** NFS-e de um mês (sem mês: o mais recente com notas), do banco via apps/api. */
export async function painelNfse(mes?: string): Promise<PainelNfse> {
  return buscarApi<PainelNfse>(mes ? `/nfse?mes=${mes}` : "/nfse");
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

/** Faturamento pelas notas de saída, 12 meses até `ate` (AAAA-MM). */
export async function faturamentoSimples(cnpj: string, ate: string): Promise<FaturamentoNotas> {
  return buscarApi<FaturamentoNotas>(`/simples/${encodeURIComponent(cnpj)}/faturamento?ate=${ate}`);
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

/** Última sincronização do cliente com o Zen. null se nunca foi sincronizado. */
/** Resumo do escritório (dados reais do banco). */
export async function obterVisaoGeral(): Promise<VisaoGeral> {
  return buscarApi<VisaoGeral>("/visao-geral");
}

/** Certidão federal mais recente de cada cliente ativo. */
export async function listarCertidoesClientes(): Promise<CertidaoCliente[]> {
  return buscarApi<CertidaoCliente[]>("/certidoes");
}

/** Certidão federal mais recente do cliente, ou null se nunca consultada. */
export async function cndFederalCliente(cnpj: string): Promise<CndFederal | null> {
  try {
    return await buscarApi<CndFederal>(`/clientes/${encodeURIComponent(cnpj)}/cnd`);
  } catch (erro) {
    if (erro instanceof Error && /respondeu (404|400)/.test(erro.message)) return null;
    throw erro;
  }
}

export async function sincronizacaoCliente(cnpj: string): Promise<SincronizacaoCliente | null> {
  try {
    return await buscarApi<SincronizacaoCliente>(
      `/clientes/${encodeURIComponent(cnpj)}/sincronizacao`,
    );
  } catch (erro) {
    if (erro instanceof Error && /respondeu (404|400)/.test(erro.message)) return null;
    throw erro;
  }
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

/** Certificados digitais (só metadados; o arquivo fica cifrado no Infisical). */
export async function listarCertificados(cliente?: string): Promise<CertificadoResumo[]> {
  return buscarApi<CertificadoResumo[]>(
    cliente ? `/certificados?cliente=${encodeURIComponent(cliente)}` : "/certificados",
  );
}

/** Clientes de regime MEI e a última guia gerada. */
export async function listarMei(): Promise<ClienteMei[]> {
  return buscarApi<ClienteMei[]>("/mei");
}

/** Guias DAS-MEI já geradas de um cliente. */
export async function obterMei(cnpj: string): Promise<MeiDoCliente> {
  return buscarApi<MeiDoCliente>(`/mei/${encodeURIComponent(cnpj)}`);
}

/** Clientes com funcionários (DCTFWeb) e o último mês consultado. */
export async function listarDctfweb(): Promise<ClienteDctfweb[]> {
  return buscarApi<ClienteDctfweb[]>("/dctfweb");
}

/** Meses consultados e guias da DCTFWeb de um cliente. */
export async function obterDctfweb(cnpj: string): Promise<DctfwebDoCliente> {
  return buscarApi<DctfwebDoCliente>(`/dctfweb/${encodeURIComponent(cnpj)}`);
}

/** Usuários do painel (só admin; a API responde 403 para colaborador). */
export async function listarUsuariosPainel(): Promise<UsuarioPainel[]> {
  return buscarApi<UsuarioPainel[]>("/usuarios");
}

/** Clientes com funcionários (FGTS Digital) e a última emissão pedida. */
export async function listarFgts(): Promise<ClienteFgts[]> {
  return buscarApi<ClienteFgts[]>("/fgts");
}

/** Parcelamentos da PGFN ativos, com a última guia pedida. */
export async function listarParcelamentosPgfn(): Promise<ParcelamentoPgfn[]> {
  return buscarApi<ParcelamentoPgfn[]>("/pgfn/parcelamentos");
}

/** Um parcelamento da PGFN com o histórico das guias. */
export async function obterParcelamentoPgfn(id: string): Promise<DetalheParcelamentoPgfn> {
  return buscarApi<DetalheParcelamentoPgfn>(`/pgfn/parcelamentos/${encodeURIComponent(id)}`);
}

/** Emissões e guias do FGTS de um cliente. */
export async function obterFgts(cnpj: string): Promise<FgtsDoCliente> {
  return buscarApi<FgtsDoCliente>(`/fgts/${encodeURIComponent(cnpj)}`);
}
