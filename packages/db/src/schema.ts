/**
 * Tabelas do banco. Os nomes das colunas são camelCase aqui e snake_case no Postgres
 * (casing: "snake_case" no drizzle.config.ts e no createDb).
 *
 * As colunas espelham os tipos normalizados do @zen/zen-client (Cliente, Certidao, Nfe,
 * Nfce, Cte), mas este pacote não importa o zen-client: quem converte um no outro é o
 * apps/ingest.
 */
import { sql } from "drizzle-orm";
import {
  bigint,
  boolean,
  char,
  date,
  index,
  integer,
  jsonb,
  numeric,
  pgEnum,
  pgTable,
  primaryKey,
  smallint,
  text,
  timestamp,
  varchar,
} from "drizzle-orm/pg-core";

/** CPF (11) ou CNPJ (14, inclusive alfanumérico), sem máscara. */
const documento = () => varchar({ length: 14 });

/**
 * Quando o sync gravou ou atualizou a linha pela última vez. O defaultNow vale só no
 * INSERT: num upsert, inclua `sincronizadoEm: sql\`now()\`` no `set` do onConflictDoUpdate.
 */
const sincronizadoEm = () => timestamp({ withTimezone: true }).notNull().defaultNow();

// ---------------------------------------------------------------------------
// CRM
// ---------------------------------------------------------------------------

export const clientes = pgTable("clientes", {
  cnpj: documento().primaryKey(),
  codigo: text().notNull(),
  nome: text().notNull(),
  inscricaoEstadual: text(),
  inscricaoMunicipal: text(),
  email: text(),
  telefone: text(),
  logradouro: text(),
  numero: integer(),
  complemento: text(),
  bairro: text(),
  cidade: text(),
  estado: text(),
  cep: text(),
  /** Código de regime do Zen; o significado ainda não foi confirmado (0 visto no probe). */
  regime: integer(),
  grupos: text().array().notNull().default(sql`'{}'::text[]`),
  sincronizadoEm: sincronizadoEm(),
});

// ---------------------------------------------------------------------------
// CND
// ---------------------------------------------------------------------------

export const tipoSolicitacao = pgEnum("tipo_solicitacao", ["manual", "automatica"]);

/** negativa = nada consta; positiva = consta algo (inclusive "com efeitos de negativa"). */
export const situacaoCertidao = pgEnum("situacao_certidao", ["negativa", "positiva"]);

export const certidoes = pgTable(
  "certidoes",
  {
    /** Id da certidão no Zen. */
    id: text().primaryKey(),
    cnpj: documento().notNull(),
    clienteId: text().notNull(),
    clienteNome: text().notNull(),
    categoriaId: text().notNull(),
    categoria: text().notNull(),
    /** "Federal", "Estadual" ou "Municipal" (texto livre no Zen). */
    esfera: text().notNull(),
    protocolo: text().notNull(),
    /** Em certidões manuais, as datas são digitadas no Zen e podem divergir do documento. */
    dataEmissao: date().notNull(),
    dataValidade: date().notNull(),
    tipoSolicitacao: tipoSolicitacao().notNull(),
    situacao: situacaoCertidao().notNull(),
    /** Diz se o cliente está em dia ("Regular" visto até agora). */
    status: text().notNull(),
    arquivoId: text().notNull(),
    conferida: boolean().notNull(),
    vigente: boolean().notNull(),
    sincronizadoEm: sincronizadoEm(),
  },
  // Sem chave estrangeira para clientes: as certidões podem chegar antes do cadastro.
  (t) => [index("certidoes_cnpj_validade_idx").on(t.cnpj, t.dataValidade)],
);

// ---------------------------------------------------------------------------
// Q-Drive: NF-e, NFC-e e CT-e numa tabela só
// ---------------------------------------------------------------------------

export const modeloDocumento = pgEnum("modelo_documento", ["nfe", "nfce", "cte"]);

/** Visto pelo cliente: nota que ele recebeu (entrada) ou emitiu (saída). */
export const movimento = pgEnum("movimento", ["entrada", "saida"]);

export const documentosFiscais = pgTable(
  "documentos_fiscais",
  {
    /** CPF/CNPJ do cliente do escritório a quem o registro pertence. */
    cliente: documento().notNull(),
    chave: char({ length: 44 }).notNull(),
    modelo: modeloDocumento().notNull(),
    /** Id do registro no Zen. */
    zenId: text().notNull(),
    serie: integer().notNull(),
    numero: integer().notNull(),
    emitenteNome: text().notNull(),
    emitenteDocumento: documento().notNull(),
    /** Nulos para consumidor não identificado (NFC-e) ou destinatário estrangeiro. */
    destinatarioNome: text(),
    destinatarioDocumento: documento(),
    /** numeric (exato) no banco; number no TypeScript, como o zen-client entrega. */
    valor: numeric({ precision: 15, scale: 2, mode: "number" }).notNull(),
    dataEmissao: date().notNull(),
    dataEntrada: date(),
    cancelada: boolean().notNull(),
    movimento: movimento().notNull(),
    /** Nulo quando a nota foi cancelada sem o evento de cancelamento: não há XML. */
    arquivoId: text(),

    // Só NF-e
    manifestacao: text(),
    operacaoId: text(),
    operacaoNome: text(),
    observacoes: text(),

    // Só CT-e
    ufInicio: char({ length: 2 }),
    ufFim: char({ length: 2 }),
    placas: text(),
    finalidade: text(),

    sincronizadoEm: sincronizadoEm(),
  },
  (t) => [
    // A mesma nota aparece nos livros do emitente e do destinatário, se os dois forem
    // clientes do escritório: o que identifica o registro é o par cliente + chave.
    primaryKey({ columns: [t.cliente, t.chave] }),
    index("documentos_fiscais_cliente_emissao_idx").on(t.cliente, t.dataEmissao),
  ],
);

// ---------------------------------------------------------------------------
// APIs oficiais: cursor de NSU por fonte e CNPJ consultado
// ---------------------------------------------------------------------------

export const fonteDistribuicao = pgEnum("fonte_distribuicao", ["nfe", "cte", "nfse"]);

/**
 * Onde parou a distribuição de cada CNPJ. Só um sistema pode consumir a fila de um CNPJ
 * na SEFAZ (senão 656), então este cursor é a fonte da verdade: grave-o na mesma
 * transação dos documentos do lote.
 */
export const cursoresDistribuicao = pgTable(
  "cursores_distribuicao",
  {
    fonte: fonteDistribuicao().notNull(),
    /** CNPJ/CPF informado na consulta (cnpjConsulta no ADN, CNPJ no distDFeInt). */
    documento: documento().notNull(),
    ultNsu: bigint({ mode: "number" }).notNull().default(0),
    /** SEFAZ: antes disso, nova consulta dá 656. Nulo = pode consultar já. */
    proximaConsultaApos: timestamp({ withTimezone: true }),
    atualizadoEm: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.fonte, t.documento] })],
);

// ---------------------------------------------------------------------------
// NFS-e (ADN do Sistema Nacional)
// ---------------------------------------------------------------------------

/** Papel do cliente na nota: prestador = serviço prestado (saída); tomador = contratado. */
export const papelNfse = pgEnum("papel_nfse", ["prestador", "tomador", "intermediario"]);

export const nfse = pgTable(
  "nfse",
  {
    /** CPF/CNPJ do cliente do escritório a quem o registro pertence. */
    cliente: documento().notNull(),
    chave: char({ length: 50 }).notNull(),
    papel: papelNfse().notNull(),
    numero: bigint({ mode: "number" }).notNull(),
    /** cStat da NFS-e (100 = gerada). */
    situacao: smallint().notNull(),
    serieDps: text().notNull(),
    numeroDps: text().notNull(),
    dataEmissao: timestamp({ withTimezone: true }).notNull(),
    dataProcessamento: timestamp({ withTimezone: true }).notNull(),
    competencia: date().notNull(),
    prestadorDocumento: documento(),
    prestadorNome: text(),
    tomadorDocumento: documento(),
    tomadorNome: text(),
    intermediarioDocumento: documento(),
    intermediarioNome: text(),
    /** cTribNac (código de tributação nacional, 6 dígitos) e a descrição oficial dele. */
    codigoServico: char({ length: 6 }).notNull(),
    descricaoCodigoServico: text().notNull(),
    descricaoServico: text().notNull(),
    /** Códigos IBGE. */
    municipioPrestacao: char({ length: 7 }),
    municipioIncidencia: char({ length: 7 }),
    valorServico: numeric({ precision: 15, scale: 2, mode: "number" }).notNull(),
    valorLiquido: numeric({ precision: 15, scale: 2, mode: "number" }).notNull(),
    baseCalculo: numeric({ precision: 15, scale: 2, mode: "number" }),
    aliquota: numeric({ precision: 5, scale: 2, mode: "number" }),
    valorIss: numeric({ precision: 15, scale: 2, mode: "number" }),
    valorRetencoes: numeric({ precision: 15, scale: 2, mode: "number" }),
    /** tributavel | imunidade | exportacao | nao-incidencia */
    tributacaoIss: text().notNull(),
    issRetido: boolean().notNull(),
    /** nao-optante | mei | me-epp (do prestador) */
    simplesNacional: text().notNull(),
    /** Recalculada a cada lote a partir de nfse_eventos. */
    cancelada: boolean().notNull().default(false),
    nsu: bigint({ mode: "number" }).notNull(),
    /** XML original, como veio do ADN. */
    xml: text().notNull(),
    sincronizadoEm: sincronizadoEm(),
  },
  (t) => [
    primaryKey({ columns: [t.cliente, t.chave] }),
    index("nfse_cliente_competencia_idx").on(t.cliente, t.competencia),
    index("nfse_chave_idx").on(t.chave),
  ],
);

/** Eventos são da nota, não do cliente: um cancelamento vale para todos os envolvidos. */
export const nfseEventos = pgTable(
  "nfse_eventos",
  {
    chave: char({ length: 50 }).notNull(),
    /** Código do evento, ex.: "101101" (cancelamento). */
    tipo: char({ length: 6 }).notNull(),
    sequencia: smallint().notNull(),
    dataEvento: timestamp({ withTimezone: true }).notNull(),
    dataProcessamento: timestamp({ withTimezone: true }).notNull(),
    autor: documento(),
    descricao: text(),
    motivo: text(),
    cancela: boolean().notNull(),
    nsu: bigint({ mode: "number" }).notNull(),
    xml: text().notNull(),
    sincronizadoEm: sincronizadoEm(),
  },
  (t) => [primaryKey({ columns: [t.chave, t.tipo, t.sequencia] })],
);

// ---------------------------------------------------------------------------
// Parcelamentos do Simples Nacional e do MEI (Integra Contador)
// ---------------------------------------------------------------------------

/** idSistema do Integra Contador. Mesma lista de SISTEMAS_PARCELAMENTO no @zen/shared. */
export const sistemaParcelamento = pgEnum("sistema_parcelamento", [
  "PARCSN",
  "PARCSN-ESP",
  "PERTSN",
  "RELPSN",
  "PARCMEI",
  "PARCMEI-ESP",
  "PERTMEI",
  "RELPMEI",
]);

export const parcelamentos = pgTable(
  "parcelamentos",
  {
    /** CNPJ do cliente (o Integra só aceita pessoa jurídica). */
    cliente: documento().notNull(),
    sistema: sistemaParcelamento().notNull(),
    /** Número do parcelamento dentro da modalidade. */
    numero: integer().notNull(),
    dataPedido: date().notNull(),
    /** Texto da Receita ("Em parcelamento", "Encerrado por Rescisão"...). */
    situacao: text().notNull(),
    dataSituacao: date().notNull(),

    // Do detalhe (OBTERPARC). Nulos enquanto não foi consultado: o sync só detalha os
    // ativos, e o que já foi gravado continua quando o parcelamento é encerrado.
    parcelasPagas: smallint(),
    valorPago: numeric({ precision: 15, scale: 2, mode: "number" }),
    /** AAAA-MM do mês da parcela paga mais recente. */
    ultimaParcelaPaga: char({ length: 7 }),
    ultimoPagamento: date(),
    valorUltimaParcela: numeric({ precision: 15, scale: 2, mode: "number" }),
    /** `dados` do OBTERPARC como veio: a consolidação muda de formato por modalidade. */
    detalhe: jsonb(),
    detalhadoEm: timestamp({ withTimezone: true }),

    sincronizadoEm: sincronizadoEm(),
  },
  (t) => [primaryKey({ columns: [t.cliente, t.sistema, t.numero] })],
);

// ---------------------------------------------------------------------------
// Simples Nacional: declarações e DAS do PGDAS-D (Integra Contador)
// ---------------------------------------------------------------------------

/** Cada declaração (original/retificadora) e cada DAS gerado, como a Receita lista por mês. */
export const simplesOperacoes = pgTable(
  "simples_operacoes",
  {
    cliente: documento().notNull(),
    /** true = declaração; false = DAS. Os números das duas séries são independentes. */
    declaracao: boolean().notNull(),
    /** Número da declaração ou do DAS (17 dígitos). */
    numero: char({ length: 17 }).notNull(),
    /** AAAA-MM: período de apuração. */
    periodo: char({ length: 7 }).notNull(),
    /** Texto da Receita: "Original", "Retificadora", "Geração de DAS", "DAS Avulso"... */
    tipo: text().notNull(),
    /** Transmissão (declaração) ou emissão (DAS). */
    data: timestamp({ withTimezone: true }).notNull(),
    /** Só declaração: situação da malha; nulo fora da malha. */
    malha: text(),
    /** Só DAS: consta pagamento? Muda com o tempo: o sync atualiza. */
    dasPago: boolean(),
    sincronizadoEm: sincronizadoEm(),
  },
  (t) => [
    primaryKey({ columns: [t.cliente, t.declaracao, t.numero] }),
    index("simples_operacoes_cliente_periodo_idx").on(t.cliente, t.periodo),
  ],
);

/**
 * Quais anos de cada cliente o sync já consultou, e quando. Separa "não consultado" de
 * "consultado e sem declarações" (que não deixa linha em simples_operacoes).
 */
export const simplesConsultas = pgTable(
  "simples_consultas",
  {
    cliente: documento().notNull(),
    ano: smallint().notNull(),
    sincronizadoEm: sincronizadoEm(),
  },
  (t) => [primaryKey({ columns: [t.cliente, t.ano] })],
);

// ---------------------------------------------------------------------------
// Tipos das linhas
// ---------------------------------------------------------------------------

export type ClienteLinha = typeof clientes.$inferSelect;
export type NovoCliente = typeof clientes.$inferInsert;
export type CertidaoLinha = typeof certidoes.$inferSelect;
export type NovaCertidao = typeof certidoes.$inferInsert;
export type DocumentoFiscalLinha = typeof documentosFiscais.$inferSelect;
export type NovoDocumentoFiscal = typeof documentosFiscais.$inferInsert;
export type CursorDistribuicaoLinha = typeof cursoresDistribuicao.$inferSelect;
export type NfseLinha = typeof nfse.$inferSelect;
export type NovaNfse = typeof nfse.$inferInsert;
export type NfseEventoLinha = typeof nfseEventos.$inferSelect;
export type NovoNfseEvento = typeof nfseEventos.$inferInsert;
export type ParcelamentoLinha = typeof parcelamentos.$inferSelect;
export type NovoParcelamento = typeof parcelamentos.$inferInsert;
export type SimplesOperacaoLinha = typeof simplesOperacoes.$inferSelect;
export type NovaSimplesOperacao = typeof simplesOperacoes.$inferInsert;
