/**
 * Contrato entre o apps/api e o apps/web: o formato JSON que cada rota devolve.
 * Só tipos, sem código. Datas em texto ISO (o JSON não tem Date).
 */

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
