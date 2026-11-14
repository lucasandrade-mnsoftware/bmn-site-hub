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
  boolean,
  char,
  date,
  index,
  integer,
  numeric,
  pgEnum,
  pgTable,
  primaryKey,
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
// Tipos das linhas
// ---------------------------------------------------------------------------

export type ClienteLinha = typeof clientes.$inferSelect;
export type NovoCliente = typeof clientes.$inferInsert;
export type CertidaoLinha = typeof certidoes.$inferSelect;
export type NovaCertidao = typeof certidoes.$inferInsert;
export type DocumentoFiscalLinha = typeof documentosFiscais.$inferSelect;
export type NovoDocumentoFiscal = typeof documentosFiscais.$inferInsert;
