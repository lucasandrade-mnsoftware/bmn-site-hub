/**
 * Contrato entre o apps/api e o apps/web: o formato JSON que cada rota devolve.
 * Só tipos, sem código. Datas em texto ISO (o JSON não tem Date).
 */
import type { SistemaParcelamento } from "./parcelamento.ts";

/** GET /nfse: uma NFS-e vista por um cliente do escritório (sem o XML). */
export type NfseResumo = {
  /** CPF/CNPJ do cliente do escritório a quem o registro pertence. */
  cliente: string;
  /** Nome do cliente tirado da própria nota (o cadastro de clientes ainda não é sincronizado). */
  clienteNome: string | null;
  chave: string;
  /** prestador = serviço que o cliente prestou (saída); tomador = serviço que contratou (entrada). */
  papel: "prestador" | "tomador" | "intermediario";
  numero: number;
  /** AAAA-MM-DD */
  competencia: string;
  /** ISO com hora. */
  dataEmissao: string;
  prestadorNome: string | null;
  prestadorDocumento: string | null;
  tomadorNome: string | null;
  tomadorDocumento: string | null;
  codigoServico: string;
  descricaoServico: string;
  valorServico: number;
  valorLiquido: number;
  valorIss: number | null;
  issRetido: boolean;
  cancelada: boolean;
};

/** GET /parcelamentos: um parcelamento de um cliente (Integra Contador), sem o detalhe bruto. */
export type ParcelamentoResumo = {
  /** CNPJ do cliente (o Integra só aceita pessoa jurídica). */
  cliente: string;
  /** Do cadastro de clientes; nulo enquanto o cadastro não for sincronizado. */
  clienteNome: string | null;
  sistema: SistemaParcelamento;
  /** Número do parcelamento dentro da modalidade. */
  numero: number;
  /** AAAA-MM-DD */
  dataPedido: string;
  /** Texto da Receita, ex.: "Em parcelamento", "Encerrado por Rescisão". */
  situacao: string;
  /** AAAA-MM-DD */
  dataSituacao: string;
  /** Calculado por parcelamentoAtivo(situacao). */
  ativo: boolean;
  /**
   * Resumo dos pagamentos. Nulos quando o detalhe não foi consultado: o sync só detalha
   * os ativos (cada consulta é cobrada).
   */
  parcelasPagas: number | null;
  valorPago: number | null;
  /** AAAA-MM: mês da parcela paga mais recente. */
  ultimaParcelaPaga: string | null;
  /** AAAA-MM-DD: data de arrecadação mais recente. */
  ultimoPagamento: string | null;
  valorUltimaParcela: number | null;
  /** ISO com hora. */
  detalhadoEm: string | null;
  sincronizadoEm: string;
};

/** Pagamento de uma parcela (demonstrativo de pagamentos do Integra). */
export type PagamentoParcelaResumo = {
  /** AAAA-MM: mês da parcela. */
  mes: string;
  /** AAAA-MM-DD */
  vencimento: string;
  /** AAAA-MM-DD */
  dataArrecadacao: string;
  valor: number;
};

/** Débito incluído na consolidação original do parcelamento. */
export type DebitoParcelado = {
  /** AAAA-MM */
  periodoApuracao: string;
  /** AAAA-MM-DD */
  vencimento: string;
  numeroProcesso: string | null;
  saldoDevedorOriginal: number;
  valorAtualizado: number;
};

export type ParcelamentoDetalhado = ParcelamentoResumo & {
  /** Vazios quando o detalhe não foi consultado (encerrados). Mais recentes primeiro. */
  pagamentos: PagamentoParcelaResumo[];
  debitos: DebitoParcelado[];
};

/** GET /parcelamentos/:cnpj */
export type ParcelamentosDoCliente = {
  cliente: string;
  clienteNome: string | null;
  /** Ativos primeiro. */
  parcelamentos: ParcelamentoDetalhado[];
};

/**
 * POST /parcelamentos/:cnpj/:sistema/parcelas (consulta cobrada, feita na hora).
 * O POST de .../guia devolve o PDF (application/pdf) ou um RespostaErroIntegra.
 */
export type ParcelasParaEmitir = {
  /** Vencidas e a do mês, que podem ter guia emitida agora. */
  parcelas: { mes: string; valor: number }[];
  /** Textos de aviso da Receita (ex.: "Não foram encontradas parcelas para emissão."). */
  avisos: string[];
};

export type RespostaErroIntegra = { erro: string; codigo?: string };
