/**
 * Formato dos dados que o dashboard exibe. Os nomes seguem as colunas do @zen/db
 * (ClienteLinha, CertidaoLinha, DocumentoFiscalLinha), para que trocar os dados de
 * exemplo pelas respostas do apps/api seja direto. O web não importa o db: estes tipos
 * são o contrato com a API.
 */

export type Cliente = {
  cnpj: string;
  nome: string;
  cidade: string | null;
  estado: string | null;
  grupos: string[];
};

export type Certidao = {
  id: string;
  cnpj: string;
  clienteNome: string;
  categoria: string;
  /** "Federal", "Estadual" ou "Municipal". */
  esfera: string;
  /** Datas em ISO (AAAA-MM-DD). */
  dataEmissao: string;
  dataValidade: string;
  /** negativa = nada consta; positiva = consta algo (pode ainda ser regular). */
  situacao: "negativa" | "positiva";
  /** Diz se o cliente está em dia ("Regular"). */
  status: string;
  tipoSolicitacao: "manual" | "automatica";
  conferida: boolean;
};

export type DocumentoFiscal = {
  /** CPF/CNPJ do cliente do escritório a quem a nota pertence. */
  cliente: string;
  chave: string;
  modelo: "nfe" | "nfce" | "cte";
  serie: number;
  numero: number;
  emitenteNome: string;
  destinatarioNome: string | null;
  valor: number;
  dataEmissao: string;
  movimento: "entrada" | "saida";
  cancelada: boolean;
  /** Nulo quando a nota foi cancelada sem o evento de cancelamento (sem XML). */
  arquivoId: string | null;
};

/** Metadados da origem dos dados, mostrados na interface. */
export type Origem = {
  /** Data usada como "hoje" nos cálculos de vencimento (ISO). */
  dataReferencia: string;
  /** Momento da última sincronização com o Zen (ISO com fuso). */
  ultimaSincronizacao: string;
  /** true enquanto o dashboard usa os dados de exemplo, antes da API existir. */
  exemplo: boolean;
};

/** Formatos das rotas do apps/api (contrato no @zen/shared). */
export type {
  AlteracaoTarefa,
  Atribuicao,
  CalculoSimples,
  CertidaoCliente,
  CertificadoResumo,
  ClienteCadastro,
  ClienteDctfweb,
  ClienteFgts,
  ClienteLista,
  ClienteMei,
  ClienteResumo,
  CndFederal,
  Colaborador,
  ConsultaCnpj,
  DadosCliente,
  DctfwebDoCliente,
  DebitoParcelado,
  DetalheParcelamentoPgfn,
  EmissaoFgts,
  FaturamentoNotas,
  FaturamentoNotasMes,
  FgtsDoCliente,
  GuiaComReciboDctfweb,
  GuiaResumo,
  ItemChecklist as ItemChecklistT,
  LinhaFgts,
  MeiDoCliente,
  MesDctfweb,
  MesNotas,
  MesSimples,
  NfseResumo,
  NotaResumo,
  PagamentoParcelaResumo,
  PainelNfse,
  PainelNotas,
  PainelTarefas,
  ParcelamentoDetalhado,
  ParcelamentoPgfn,
  ParcelamentoResumo,
  ParcelamentosDoCliente,
  ParcelasParaEmitir,
  PedidoCalculoSimples,
  QuadroSimples,
  ReciboDctfweb,
  RespostaErroIntegra,
  ResultadoGeracaoTarefas,
  ResumoSincronizacao,
  ServicoCatalogo,
  SimplesDoCliente,
  SimplesResumo,
  SincronizacaoCliente,
  Tarefa,
  UsuarioPainel,
  VisaoGeral,
} from "@zen/shared";
