/**
 * Contrato entre o apps/api e o apps/web: o formato JSON que cada rota devolve.
 * Só tipos, sem código. Datas em texto ISO (o JSON não tem Date).
 */
import type { Regime } from "./clientes.ts";
import type { SaldoPorOrigemDctfweb } from "./dctfweb.ts";
import type { SistemaParcelamento } from "./parcelamento.ts";
import type { PendenciaPgfn, PrestacaoSispar, SituacaoPgfn } from "./pgfn.ts";
import type { BaixaAutomatica, Departamento, Recorrencia, StatusTarefa } from "./tarefas.ts";

/** NF-e, NFC-e ou CT-e vista por um cliente do escritório (vinda do Q-Drive do Zen). */
export type NotaResumo = {
  /** CPF/CNPJ do cliente do escritório a quem o registro pertence. */
  cliente: string;
  /** Do cadastro de clientes; nulo se o cliente não estiver cadastrado. */
  clienteNome: string | null;
  chave: string;
  modelo: "nfe" | "nfce" | "cte";
  serie: number;
  numero: number;
  emitenteNome: string;
  emitenteDocumento: string;
  destinatarioNome: string | null;
  destinatarioDocumento: string | null;
  valor: number;
  /** AAAA-MM-DD */
  dataEmissao: string;
  cancelada: boolean;
  movimento: "entrada" | "saida";
  /** Nulo quando a nota foi cancelada sem o evento de cancelamento (sem XML). */
  arquivoId: string | null;
};

/** GET /notas?modelo=&mes=: as notas de um mês e os meses que têm notas. */
export type PainelNotas = {
  modelo: NotaResumo["modelo"];
  /** AAAA-MM mostrado; nulo se ainda não há nenhuma nota desse modelo. */
  mes: string | null;
  /** Meses com notas, do mais recente ao mais antigo. */
  meses: { mes: string; quantidade: number }[];
  notas: NotaResumo[];
};

/** Uma NFS-e vista por um cliente do escritório (vinda do Q-Drive do Zen). */
export type NfseResumo = {
  /** CPF/CNPJ do cliente do escritório a quem o registro pertence. */
  cliente: string;
  /** Do cadastro de clientes; nulo se o cliente não estiver cadastrado. */
  clienteNome: string | null;
  /** Id do registro no Zen (a NFS-e do Zen não tem chave de acesso). */
  zenId: string;
  numero: string;
  /** prestador = serviço que o cliente prestou (saída); tomador = que contratou (entrada). */
  papel: "prestador" | "tomador";
  prestadorNome: string;
  prestadorDocumento: string;
  tomadorNome: string | null;
  tomadorDocumento: string | null;
  /** AAAA-MM-DD */
  dataEmissao: string;
  /** AAAA-MM-DD */
  competencia: string;
  valorLiquido: number;
  municipio: string | null;
  cancelada: boolean;
};

/** GET /nfse?mes=: as NFS-e de um mês (pela emissão) e os meses que têm notas. */
export type PainelNfse = {
  /** AAAA-MM mostrado; nulo se ainda não há nenhuma NFS-e. */
  mes: string | null;
  meses: { mes: string; quantidade: number }[];
  notas: NfseResumo[];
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
  /**
   * Parcelas que faltam (total da consolidação, ou da reconsolidação mais recente, menos as
   * pagas depois dela) e o valor de referência: a última parcela paga (com Selic) ou a
   * parcela básica. Null sem detalhe ou se não for ativo.
   */
  restantes: { parcelas: number; valorPrestacao: number | null } | null;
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

// ---------------------------------------------------------------------------
// Simples Nacional (PGDAS-D pelo Integra Contador)
// ---------------------------------------------------------------------------

/** Uma operação do PGDAS-D num período: declaração (original/retificadora) ou DAS. */
export type OperacaoSimples = {
  /** Texto da Receita: "Original", "Retificadora", "Geração de DAS", "DAS Avulso"... */
  tipo: string;
  /** true para Original/Retificadora; false para os DAS. */
  declaracao: boolean;
  /** Número da declaração ou do DAS (17 dígitos). */
  numero: string;
  /** ISO com hora: transmissão (declaração) ou emissão (DAS). */
  data: string | null;
  /** Só declaração: situação da malha ("Retida em Malha", "Liberada"...); null = fora da malha. */
  malha: string | null;
  /** Só DAS: consta pagamento? null nas declarações. */
  dasPago: boolean | null;
};

/** Situação de um mês (período de apuração) de um cliente. */
export type MesSimples = {
  /** AAAA-MM */
  periodo: string;
  declarada: boolean;
  retificada: boolean;
  /** Malha da declaração mais recente; null = fora da malha. */
  malha: string | null;
  dasEmitidos: number;
  /** Algum DAS do mês consta como pago. */
  pago: boolean;
  /** O mês entrou na consolidação de um parcelamento do Simples em vigor. */
  parcelado?: boolean;
  /** Declarado sem valor devido (débito 0,00), visto no PDF da declaração ou no Gerar DAS. */
  semValorDevido?: boolean;
};

/** GET /simples?ano=AAAA (sem ano: o mais recente consultado). */
export type QuadroSimples = {
  /** null quando nenhum ano foi consultado ainda. */
  ano: number | null;
  /** Anos com alguma consulta, mais recentes primeiro. */
  anos: number[];
  clientes: SimplesResumo[];
};

/** Um cliente no quadro do ano, com os meses que têm alguma operação. */
export type SimplesResumo = {
  cliente: string;
  clienteNome: string | null;
  ano: number;
  meses: MesSimples[];
  /** ISO com hora: quando o sync consultou esse ano. */
  sincronizadoEm: string;
};

/** GET /simples/:cnpj?ano=AAAA */
export type SimplesDoCliente = {
  cliente: string;
  clienteNome: string | null;
  ano: number;
  /** Anos deste cliente já consultados pelo sync, mais recentes primeiro. */
  anosSincronizados: number[];
  sincronizadoEm: string;
  /** Mais recentes primeiro. */
  periodos: { mes: MesSimples; operacoes: OperacaoSimples[] }[];
};

/** Faturamento de um mês pelas notas de saída do cliente (sem canceladas). */
export type FaturamentoNotasMes = {
  /** AAAA-MM (pela data de emissão). */
  mes: string;
  nfe: number;
  nfce: number;
  /** NFS-e prestadas. */
  nfse: number;
  total: number;
  quantidade: number;
};

/**
 * GET /simples/:cnpj/faturamento?ate=AAAA-MM: os 12 meses até `ate`, do mais antigo ao
 * mais recente (mês sem nota vem zerado). É uma estimativa pelas notas no Zen: não
 * desconta devoluções e não é a receita declarada no PGDAS-D.
 */
export type FaturamentoNotas = {
  cliente: string;
  ate: string;
  meses: FaturamentoNotasMes[];
  /** Saídas do ano-calendário de `ate` até `ate` (estimativa da RBA). */
  acumuladoAno: number;
  /** DAS pagos por período de apuração (PAGTOWEB), alinhado com `meses`. */
  recolhimento: { mes: string; valor: number }[];
};

/**
 * POST /simples/:cnpj/calcular: simulação do PGDAS-D (a declaração NÃO é transmitida).
 * Regime de competência. As receitas interna e externa saem das atividades.
 */
export type PedidoCalculoSimples = {
  /** AAAA-MM */
  periodo: string;
  tipoDeclaracao: "original" | "retificadora";
  estabelecimentos: {
    cnpj: string;
    /** Vazio = estabelecimento sem receita no mês. */
    atividades: { idAtividade: number; valor: number }[];
  }[];
  /** Folha de salários por mês (obrigatória a partir do período 2026-11). */
  folhasSalario?: { periodo: string; valor: number }[];
};

export type CalculoSimples = {
  periodo: string;
  valores: { codigoTributo: number; tributo: string; valor: number }[];
  total: number;
  /** Avisos da Receita (ex.: entrega fora do prazo gera multa). */
  avisos: string[];
};

// ---------------------------------------------------------------------------
// Tarefas do escritório (agenda de serviços e obrigações)
// ---------------------------------------------------------------------------

/** GET /equipe */
export type Colaborador = {
  id: number;
  nome: string;
  email: string | null;
  departamento: Departamento;
  ativo: boolean;
};

/** GET /servicos: um serviço ou obrigação do catálogo. */
export type ServicoCatalogo = {
  id: number;
  codigo: string;
  nome: string;
  departamento: Departamento;
  recorrencia: Recorrencia;
  /** Meses depois da competência em que vence (0 = no mesmo mês). */
  mesesAposCompetencia: number;
  /** Dia do vencimento (dia maior que o mês = último dia). */
  diaPrazo: number;
  /** Só anual: mês da competência que gera a tarefa. */
  mesCompetenciaAnual: number | null;
  /** Passo a passo copiado para cada tarefa gerada. */
  checklist: string[];
  baixaAutomatica: BaixaAutomatica | null;
  ativo: boolean;
};

/** GET /clientes: cadastro mínimo para escolher clientes nas telas. */
export type ClienteResumo = {
  cnpj: string;
  nome: string;
  cidade: string | null;
  estado: string | null;
};

/** GET /atribuicoes: o cliente tem o serviço, com um responsável. */
export type Atribuicao = {
  cliente: string;
  clienteNome: string | null;
  servicoId: number;
  responsavelId: number | null;
  ativo: boolean;
};

export type ItemChecklist = { texto: string; feito: boolean };

/** Uma tarefa: um serviço de um cliente numa competência. */
export type Tarefa = {
  id: number;
  cliente: string;
  clienteNome: string | null;
  servicoId: number;
  servicoNome: string;
  departamento: Departamento;
  /** AAAA-MM */
  competencia: string;
  /** AAAA-MM-DD */
  prazo: string;
  responsavelId: number | null;
  responsavelNome: string | null;
  status: StatusTarefa;
  checklist: ItemChecklist[];
  observacao: string | null;
  /** ISO com hora. */
  concluidaEm: string | null;
  /** Nome de quem concluiu, ou a origem da baixa automática. */
  concluidaPor: string | null;
  /** Se o serviço tem baixa automática (e qual). */
  baixaAutomatica: BaixaAutomatica | null;
};

/** GET /tarefas?competencia=AAAA-MM */
export type PainelTarefas = {
  competencia: string;
  /** Competências que já têm tarefas, mais recentes primeiro. */
  competencias: string[];
  tarefas: Tarefa[];
};

/** POST /tarefas/gerar */
export type ResultadoGeracaoTarefas = {
  competencia: string;
  criadas: number;
  /** Concluídas agora pela baixa automática. */
  baixadas: number;
};

/** PATCH /tarefas/:id (só os campos enviados mudam). */
export type AlteracaoTarefa = {
  status?: StatusTarefa;
  responsavelId?: number | null;
  checklist?: ItemChecklist[];
  observacao?: string | null;
  /** Quem está alterando (nome); vira concluidaPor ao concluir. Até haver login. */
  autor?: string;
};

// ---------------------------------------------------------------------------
// Cadastro de clientes
// ---------------------------------------------------------------------------

/** GET /clientes: linha da lista (compatível com ClienteResumo). */
export type ClienteLista = ClienteResumo & {
  nomeFantasia: string | null;
  regimeTributario: Regime | null;
  ativo: boolean;
  procuracaoEcac: boolean;
  autXml: boolean;
  /** Veio do Zen (tem código) ou foi cadastrado no painel. */
  doZen: boolean;
};

/** Campos que o painel edita. Datas em AAAA-MM-DD; nulo = não informado. */
export type DadosCliente = {
  nome: string;
  nomeFantasia: string | null;
  inscricaoEstadual: string | null;
  inscricaoMunicipal: string | null;
  email: string | null;
  telefone: string | null;
  logradouro: string | null;
  numero: string | null;
  complemento: string | null;
  bairro: string | null;
  cidade: string | null;
  estado: string | null;
  cep: string | null;
  municipioIbge: string | null;
  situacaoCadastral: string | null;
  dataAbertura: string | null;
  cnae: string | null;
  cnaeDescricao: string | null;
  regimeTributario: Regime | null;
  temFuncionarios: boolean | null;
  contribuinteIcms: boolean | null;
  contribuinteIss: boolean | null;
  procuracaoEcac: boolean;
  procuracaoEcacValidade: string | null;
  procuracaoAdn: boolean;
  autXml: boolean;
  certificadoValidade: string | null;
  ativo: boolean;
  dataEntrada: string | null;
  dataSaida: string | null;
  responsavelFiscalId: number | null;
  responsavelPessoalId: number | null;
  responsavelContabilId: number | null;
  emailEnvio: string | null;
  whatsappEnvio: string | null;
  observacoes: string | null;
};

/** GET /clientes/:cnpj */
export type ClienteCadastro = DadosCliente & {
  cnpj: string;
  /** Código no Zen; nulo se cadastrado no painel. */
  codigoZen: string | null;
  /** ISO com hora: última consulta à Receita gravada. */
  receitaConsultadaEm: string | null;
};

/** GET /clientes/:cnpj/sincronizacao: a última sincronização do cliente com o Zen. */
export type SincronizacaoCliente = {
  id: number;
  origem: "cadastro" | "botao" | "abertura" | "agenda";
  status: "na_fila" | "rodando" | "ok" | "falhou";
  /** ISO com hora. */
  pedidoEm: string;
  iniciadoEm: string | null;
  terminadoEm: string | null;
  /** AAAA-MM-DD: de quando as notas foram buscadas. */
  desde: string;
  /** Só contagens. Nulo enquanto não terminou. */
  resumo: ResumoSincronizacao | null;
  erro: string | null;
};

export type ResumoSincronizacao = {
  cadastro: "trazido" | "fora-do-zen" | "falhou";
  /**
   * Certidão federal (Consulta CND do SERPRO; 1 consulta, cobrada) no cadastro.
   * emitida = certidão válida; nao_emitida = pendência; impeditiva = situação cadastral;
   * sem-cnd = chaves CND_* ausentes. Ausente em sincronizações antigas.
   */
  cnd?: {
    situacao: "emitida" | "nao_emitida" | "impeditiva" | "nao_cadastrado" | "sem-cnd" | "falhou";
    /** AAAA-MM-DD */
    validaAte?: string;
    erro?: string;
  };
  notas: { nfe: number; nfce: number; cte: number; nfse: number };
  falhasNotas: number;
  /**
   * PGDAS-D (cobrado). Regime em branco ou Simples: consulta. consultado | fora-do-simples
   * (nenhum período ou recusa da Receita: ignorado, não entra na página) | nao-simples
   * (regime do cadastro não é Simples) | sem-integra (INTEGRA_* ausentes) | falhou
   * (erro temporário). Ausente em sincronizações antigas.
   */
  simples?: {
    situacao: "consultado" | "fora-do-simples" | "nao-simples" | "sem-integra" | "falhou";
    anos: number[];
    erro?: string;
  };
  /**
   * Dívida ativa do MEI (PGMEI, cobrado). Só se o cliente não caiu no Simples: consultado |
   * pulado (caiu no Simples, ou a consulta do Simples falhou) | nao-simples (regime
   * presumido/real/outro) | sem-integra | falhou.
   */
  mei?: {
    situacao: "consultado" | "pulado" | "nao-simples" | "sem-integra" | "falhou";
    dividas: number;
    erro?: string;
  };
  /**
   * DCTFWeb previdenciária dos últimos 12 meses (um recibo por mês; cobrado), só para quem
   * tem funcionários no cadastro. Independe da cascata Simples/MEI.
   */
  dctfweb?: {
    situacao: "consultado" | "sem-funcionarios" | "sem-integra" | "falhou";
    /** Meses consultados e quantos tinham recibo. */
    meses?: number;
    declarados?: number;
    /** AAAA-MM: o mês mais recente (o resto do resumo é dele). */
    periodo?: string;
    declarada?: boolean;
    /** Declaração do mês aberta e não transmitida. */
    emAndamento?: boolean;
    erro?: string;
  };
  /**
   * Parcelamentos (cobrado), só as 4 modalidades do grupo em que o cliente caiu (`grupo`).
   * fora = não caiu em nenhum dos dois; nao-simples = regime presumido/real/outro.
   */
  parcelamentos?: {
    situacao: "consultado" | "fora" | "nao-simples" | "sem-integra" | "falhou";
    grupo?: "simples" | "mei";
    total: number;
    ativos: number;
    erro?: string;
  };
};

/**
 * GET /receita/cnpj/:cnpj: dados públicos para preencher o formulário (nada é gravado).
 * A fonte é trocável (hoje BrasilAPI; depois SERPRO).
 */
export type ConsultaCnpj = Pick<
  DadosCliente,
  | "nome"
  | "nomeFantasia"
  | "email"
  | "telefone"
  | "logradouro"
  | "numero"
  | "complemento"
  | "bairro"
  | "cidade"
  | "estado"
  | "cep"
  | "municipioIbge"
  | "situacaoCadastral"
  | "dataAbertura"
  | "cnae"
  | "cnaeDescricao"
> & {
  cnpj: string;
  regimeSugerido: Regime | null;
  /** Por que esse regime foi sugerido. */
  motivoRegime: string | null;
  fonte: string;
};

// ---------------------------------------------------------------------------
// Certificados digitais (o .pfx e a senha ficam cifrados no Infisical; aqui só metadados)
// ---------------------------------------------------------------------------

export type StatusCertificado = "ativo" | "substituido" | "revogado" | "vencido";

/** GET /certificados: linha da lista. Datas em AAAA-MM-DD. */
export type CertificadoResumo = {
  id: number;
  /** CNPJ/CPF do cliente dono; nulo = certificado do escritório. */
  cliente: string | null;
  clienteNome: string | null;
  titularDocumento: string | null;
  titularNome: string | null;
  emissor: string | null;
  validoDe: string | null;
  validoAte: string;
  status: StatusCertificado;
  /** ISO com hora. */
  dataUpload: string;
  enviadoPor: string;
};

/** POST /certificados: o .pfx em base64 e a senha. Sem `cliente` = do escritório. */
export type NovoCertificado = {
  pfxBase64: string;
  senha: string;
  cliente?: string | null;
};

// ---------------------------------------------------------------------------
// Guias emitidas (DAS do Simples, DAS-MEI e parcelamento; nenhuma diz se foi paga)
// ---------------------------------------------------------------------------

export type TipoGuia =
  | "das_simples"
  | "das_mei"
  | "parcelamento_simples"
  | "parcelamento_mei"
  | "dctfweb"
  | "fgts";

/** Uma guia emitida. Datas AAAA-MM-DD; geradoEm ISO com hora; nulo = a Receita não devolveu. */
export type GuiaResumo = {
  id: number;
  tipo: TipoGuia;
  /** Só parcelamento: a modalidade (PARCSN, PARCMEI...). */
  sistema: string | null;
  numeroParcelamento: number | null;
  /** AAAA-MM: mês de apuração (DAS) ou da parcela. */
  periodo: string;
  numeroDocumento: string | null;
  vencimento: string | null;
  pagarAte: string | null;
  principal: number | null;
  multa: number | null;
  juros: number | null;
  total: number | null;
  /** Só DAS-MEI: INSS, ICMS e/ou ISS. */
  composicao: { codigo: string; denominacao: string; total: number }[];
  origem: "painel" | "envio";
  geradoEm: string;
  geradoPor: string | null;
  /** ISO com hora; null = não mandada pelo WhatsApp. */
  enviadaEm: string | null;
  /** "real" = ao cliente; "ensaio" = ao número de ensaio. */
  enviadaModo: "real" | "ensaio" | null;
};

/** GET /mei: clientes com regime MEI no cadastro. */
export type ClienteMei = {
  cnpj: string;
  nome: string;
  ativo: boolean;
  ultimoDas: Pick<GuiaResumo, "periodo" | "total" | "vencimento" | "geradoEm"> | null;
  /** DAS-MEI vencidos e não pagos nos meses consultados (`mei_meses`); null = nunca consultado. */
  vencidos: number | null;
  /** Débitos em dívida ativa registrados. */
  dividas: number;
};

/** GET /mei/:cnpj: os DAS-MEI já gerados. */
export type MeiDoCliente = {
  cnpj: string;
  nome: string;
  guias: GuiaResumo[];
  /** Débitos em dívida ativa, da última sincronização (mais recentes primeiro). */
  dividas: {
    /** AAAA-MM */
    periodo: string;
    tributo: string;
    valor: number;
    ente: string;
    situacao: string;
  }[];
  /** ISO com hora: quando os débitos acima foram consultados; null = nenhum registrado. */
  dividasConsultadasEm: string | null;
  /**
   * Meses do DAS-MEI pela tentativa de gerar a guia (mais recentes primeiro). Os meses
   * "não optante" não vêm (fora do SIMEI).
   */
  meses: {
    /** AAAA-MM */
    periodo: string;
    situacao: "pago" | "aberto";
    valor: number | null;
    /** AAAA-MM-DD */
    vencimento: string | null;
    consultadoEm: string;
  }[];
};

// ---------------------------------------------------------------------------
// DCTFWeb previdenciária (a API só devolve PDF: sem valores na tela)
// ---------------------------------------------------------------------------

/** Situação de um mês: declarada = há recibo. consultadoEm ISO com hora. */
export type MesDctfweb = {
  /** AAAA-MM */
  periodo: string;
  declarada: boolean;
  /**
   * declarada = há recibo; em_andamento = aberta e não transmitida; sem_procuracao = a
   * Receita negou acesso (procuração no e-CAC); sem_recibo = o resto.
   */
  situacao: "declarada" | "em_andamento" | "sem_procuracao" | "sem_recibo";
  aviso: string | null;
  /** Lidos do PDF do recibo; null quando não há recibo ou a leitura falhou. */
  numeroRecibo: string | null;
  retificadora: boolean | null;
  transmitidaEm: string | null;
  debitosApurados: number | null;
  saldoPagar: number | null;
  /** Só os tributos com débito ou saldo. */
  tributos: { tributo: string; debito: number; saldo: number }[];
  /**
   * Saldo a pagar por sistema de origem, da declaração completa (consulta cobrada à parte).
   * null = ainda não consultada.
   */
  saldoPorOrigem: SaldoPorOrigemDctfweb | null;
  /** Guia paga do mês (PAGTOWEB): soma e data do pagamento mais recente; null = sem pagamento achado. */
  pago: { valor: number; data: string | null } | null;
  /** Débitos da declaração completa, por código de receita (null = não consultada). */
  debitos: { codigo: string; descricao: string; debito: number; saldo: number }[] | null;
  consultadoEm: string;
};
/** GET /dctfweb: clientes com funcionários no cadastro (ou com mês já consultado). */
export type ClienteDctfweb = {
  cnpj: string;
  nome: string;
  ativo: boolean;
  temFuncionarios: boolean | null;
  ultimoMes: MesDctfweb | null;
};

/** GET /dctfweb/:cnpj */
/**
 * POST /dctfweb/:cnpj/guia: a guia e, se o recibo foi consultado agora, o recibo (PDFs em
 * base64). `recibo` null: o mês já tinha recibo gravado e não foi consultado de novo.
 */
/**
 * POST /dctfweb/:cnpj/guia: PDFs em base64. `recibo` só quando foi consultado agora;
 * `detalhamento` (declaração completa) só se pedido com `detalhamento: true`.
 */
export type GuiaComReciboDctfweb = {
  recibo: string | null;
  guia: string;
  detalhamento: string | null;
  /** Com "Mandar pro cliente": o que aconteceu com o envio (null = não pedido). */
  envio: string | null;
};

/** POST /dctfweb/:cnpj/recibo: PDFs em base64; `detalhamento` só se pedido. */
export type ReciboDctfweb = { recibo: string; detalhamento: string | null };

export type DctfwebDoCliente = {
  cnpj: string;
  nome: string;
  temFuncionarios: boolean | null;
  meses: MesDctfweb[];
  guias: GuiaResumo[];
};

// ---------------------------------------------------------------------------
// Usuários do painel (só admin gerencia)
// ---------------------------------------------------------------------------

/** GET /usuarios. Papel: admin vê Configurações; colaborador usa o resto do painel. */
export type UsuarioPainel = {
  id: number;
  email: string;
  nome: string;
  admin: boolean;
  ativo: boolean;
  /** ISO com hora; null = nunca entrou. */
  ultimoLogin: string | null;
  criadoEm: string;
};

/** POST /usuarios */
export type NovoUsuario = { email: string; nome: string; admin: boolean; senha: string };

/**
 * PATCH /usuarios/:id (só o que mudar). Para redefinir a `senha` de alguém, o admin confirma
 * com a própria senha em `senhaAdmin`.
 */
export type AlteracaoUsuario = {
  nome?: string;
  admin?: boolean;
  ativo?: boolean;
  senha?: string;
  senhaAdmin?: string;
};

// ---------------------------------------------------------------------------
// FGTS Digital (GFD): robô no portal, no worker; o PDF fica guardado em guias_pdf
// ---------------------------------------------------------------------------

export type StatusLinhaFgts =
  | "EMITIDA"
  | "SEM DEBITO"
  | "SEM PROCURACAO"
  | "CERTIFICADO VENCIDO"
  | "LOGIN BLOQUEADO"
  | "ERRO";

/** Uma linha do resultado da emissão (uma por guia, ou uma por empresa sem guia). */
export type LinhaFgts = {
  tipo: string | null;
  /** DD/MM/AAAA, como no portal. */
  vencimento: string | null;
  valor: number | null;
  via: "PROCURACAO" | "ECNPJ" | null;
  status: StatusLinhaFgts;
  detalhe: string | null;
  comoPdf?: "download" | "aba" | "embutido";
  /** Guia registrada (PDF para baixar), quando há. */
  guiaId?: number | null;
};

/** Um pedido de emissão. Datas ISO com hora. */
export type EmissaoFgts = {
  id: number;
  /** AAAA-MM */
  competencia: string;
  status: "na_fila" | "rodando" | "ok" | "falhou";
  linhas: LinhaFgts[];
  erro: string | null;
  pedidoEm: string;
  terminadoEm: string | null;
  pedidoPor: string | null;
};

/** GET /fgts: clientes com funcionários (ou com emissão feita). */
export type ClienteFgts = {
  cnpj: string;
  nome: string;
  ativo: boolean;
  temFuncionarios: boolean | null;
  ultimaEmissao: EmissaoFgts | null;
};

/** GET /fgts/:cnpj */
export type FgtsDoCliente = {
  cnpj: string;
  nome: string;
  temFuncionarios: boolean | null;
  emissoes: EmissaoFgts[];
  /** Guias do FGTS registradas; `temPdf` = dá para baixar sem rodar o robô. */
  guias: (GuiaResumo & { temPdf: boolean })[];
};

/** GET /clientes/:cnpj/cnd: a certidão federal mais recente (Consulta CND do SERPRO). */
export type CndFederal = {
  id: number;
  situacao: "emitida" | "nao_emitida" | "impeditiva" | "nao_cadastrado";
  mensagem: string | null;
  tipo: string | null;
  codigoControle: string | null;
  emitidaEm: string | null;
  /** AAAA-MM-DD */
  validaAte: string | null;
  temPdf: boolean;
  consultadaEm: string;
};

/** Certidão federal de um cliente ativo (GET /certidoes e visão geral). */
export type CertidaoCliente = {
  cnpj: string;
  nome: string;
  regime: Regime | null;
  /** Consulta mais recente; null = nunca consultada. */
  cnd: {
    id: number;
    situacao: CndFederal["situacao"];
    tipo: string | null;
    /** AAAA-MM-DD */
    validaAte: string | null;
    temPdf: boolean;
    consultadaEm: string;
  } | null;
};

/** Notas (NF-e, NFC-e e CT-e) de um mês: quantidade e valores não cancelados. */
export type MesNotas = { mes: string; quantidade: number; entradas: number; saidas: number };

/** GET /visao-geral: resumo do escritório com dados reais. */
export type VisaoGeral = {
  /** AAAA-MM-DD (Recife). */
  hoje: string;
  clientesAtivos: number;
  /** Últimos 12 meses com notas, do mais antigo ao mais recente. */
  notasPorMes: MesNotas[];
  certidoes: CertidaoCliente[];
  parcelamentosAtivos: number;
  clientesComParcelamento: number;
};

// ---------------------------------------------------------------------------
// Parcelamentos da PGFN (sem API: guia pelo SISPAR com captcha resolvido por uma pessoa)
// ---------------------------------------------------------------------------

export type NaturezaPgfn = "simples" | "previdenciario" | "demais" | "outro";

/** Onde um arquivo gerado fica guardado (mesma união em @zen/db, `arquivos.ts`). */
export type ArmazenamentoArquivo = "local" | "r2" | "banco";

/** Pedido de guia do mês. status: na_fila → rodando (janela aberta) → ok | falhou. */
export type EmissaoPgfn = {
  id: number;
  /** AAAA-MM */
  competencia: string;
  status: "na_fila" | "rodando" | "ok" | "falhou";
  /** `local` = PDF no computador onde o robô rodou; `r2` = no Cloudflare R2. */
  armazenamento: ArmazenamentoArquivo | null;
  /** Caminho do PDF no armazenamento (absoluto, no local). Baixar: GET /pgfn/emissoes/:id/pdf. */
  arquivo: string | null;
  erro: string | null;
  /** Situação do mês lida no SISPAR (null se a tabela não foi lida). */
  situacao: SituacaoPgfn | null;
  /** Prestações anteriores em atraso. */
  pendencias: PendenciaPgfn[];
  /** Prestações sem pagamento no SISPAR (em atraso, a do mês e as seguintes). */
  parcelasRestantes: number | null;
  /** "Valor da Prestação" do quadro de emissão, com juros. */
  valorPrestacao: number | null;
  /** Guia mandada ao cliente (robô ou marcada à mão). */
  enviadaCliente: boolean;
  enviadaEm: string | null;
  /** teste = foi para o número do escritório; real = ao cliente; manual = marcada no painel. */
  enviadaModo: "teste" | "real" | "manual" | null;
  pedidoEm: string;
  terminadoEm: string | null;
};

/** GET /pgfn/parcelamentos: os parcelamentos ativos, com a emissão mais recente. */
export type ParcelamentoPgfn = {
  id: number;
  cliente: string;
  clienteNome: string;
  numero: string;
  natureza: NaturezaPgfn;
  observacao: string | null;
  ultimaEmissao: EmissaoPgfn | null;
  /** Da leitura mais recente do SISPAR com parcelas restantes (null = ainda não lido). */
  restantes: { parcelas: number; valorPrestacao: number | null; competencia: string } | null;
};

/** GET /pgfn/parcelamentos/:id: o parcelamento (ativo ou não) e todas as guias pedidas. */
export type DetalheParcelamentoPgfn = {
  parcelamento: ParcelamentoPgfn & { ativo: boolean; criadoEm: string };
  /** Da mais recente para a mais antiga. */
  emissoes: EmissaoPgfn[];
  /** Tabela de prestações da consulta mais recente ao SISPAR (null = ainda não lida). */
  prestacoes: { lidaEm: string; linhas: PrestacaoSispar[] } | null;
  /** "Data da Adesão" da leitura mais recente do SISPAR (dd/mm/aaaa). */
  dataAdesao: string | null;
};

/** POST /pgfn/parcelamentos */
export type NovoParcelamentoPgfn = {
  cliente: string;
  numero: string;
  natureza: NaturezaPgfn;
  observacao?: string | null;
};
