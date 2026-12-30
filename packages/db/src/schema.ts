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
  bigserial,
  boolean,
  char,
  check,
  customType,
  date,
  index,
  integer,
  jsonb,
  numeric,
  pgEnum,
  pgTable,
  primaryKey,
  serial,
  smallint,
  text,
  timestamp,
  uniqueIndex,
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

/** MEI, Simples, Lucro Presumido, Lucro Real ou outro (imune, isenta, arbitrado...). */
export const regimeTributario = pgEnum("regime_tributario", [
  "mei",
  "simples",
  "presumido",
  "real",
  "outro",
]);

/**
 * Cadastro de clientes do escritório. O painel manda: Zen (sync:clientes) e Receita
 * (consulta do CNPJ) só preenchem campos vazios, nunca sobrescrevem o que foi editado.
 * Nulo em sim/não = ainda não informado.
 */
export const clientes = pgTable("clientes", {
  cnpj: documento().primaryKey(),
  /** Código do cliente no Zen; nulo para quem foi cadastrado direto no painel. */
  codigo: text(),
  /** Razão social. */
  nome: text().notNull(),
  nomeFantasia: text(),
  inscricaoEstadual: text(),
  inscricaoMunicipal: text(),
  email: text(),
  telefone: text(),
  logradouro: text(),
  /** Texto: a Receita manda "SN". */
  numero: text(),
  complemento: text(),
  bairro: text(),
  cidade: text(),
  estado: text(),
  cep: text(),
  /** Código IBGE do município (7 dígitos): NFS-e e regras municipais. */
  municipioIbge: char({ length: 7 }),
  /** Código de regime do Zen; o significado ainda não foi confirmado (0 visto no probe). */
  regime: integer(),
  grupos: text().array().notNull().default(sql`'{}'::text[]`),

  // Receita (consulta pública do CNPJ)
  situacaoCadastral: text(),
  dataAbertura: date(),
  cnae: text(),
  cnaeDescricao: text(),
  /** Quando os dados da Receita foram consultados pela última vez. */
  receitaConsultadaEm: timestamp({ withTimezone: true }),

  // Tributação
  regimeTributario: regimeTributario(),
  temFuncionarios: boolean(),
  contribuinteIcms: boolean(),
  contribuinteIss: boolean(),

  // Acessos da BMN aos dados do cliente
  procuracaoEcac: boolean().notNull().default(false),
  procuracaoEcacValidade: date(),
  procuracaoAdn: boolean().notNull().default(false),
  /** O emissor do cliente põe o CNPJ da BMN no autXML das notas de saída. */
  autXml: boolean().notNull().default(false),
  /** Validade do certificado A1 do cliente, se o escritório guarda um. */
  certificadoValidade: date(),

  // Escritório
  ativo: boolean().notNull().default(true),
  dataEntrada: date(),
  dataSaida: date(),
  responsavelFiscalId: integer().references(() => colaboradores.id),
  responsavelPessoalId: integer().references(() => colaboradores.id),
  responsavelContabilId: integer().references(() => colaboradores.id),

  // Contatos para envio de guias e documentos
  emailEnvio: text(),
  whatsappEnvio: text(),
  observacoes: text(),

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
// NFS-e do Q-Drive (Zen). As tabelas nfse/nfse_eventos acima são do ADN (parado).
// ---------------------------------------------------------------------------

/** NFS-e vinda do Zen. Sem chave de acesso: o registro é o Id do Zen, por cliente. */
export const nfseZen = pgTable(
  "nfse_zen",
  {
    /** CPF/CNPJ do cliente do escritório consultado. */
    cliente: documento().notNull(),
    /** Id do registro no Zen. */
    zenId: text().notNull(),
    numero: text().notNull(),
    /** prestador = o cliente prestou (saída); tomador = contratou (entrada). */
    papel: papelNfse().notNull(),
    prestadorNome: text().notNull(),
    prestadorDocumento: documento().notNull(),
    tomadorNome: text(),
    tomadorDocumento: documento(),
    dataEmissao: date().notNull(),
    competencia: date().notNull(),
    valorLiquido: numeric({ precision: 15, scale: 2, mode: "number" }).notNull(),
    municipio: text(),
    xmlPadraoId: text(),
    xmlOriginalId: text(),
    pdfId: text(),
    cancelada: boolean().notNull(),
    sincronizadoEm: sincronizadoEm(),
  },
  (t) => [
    primaryKey({ columns: [t.cliente, t.zenId] }),
    index("nfse_zen_cliente_emissao_idx").on(t.cliente, t.dataEmissao),
  ],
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
/**
 * Meses do Simples declarados sem valor devido (débito 0,00): visto no PDF da declaração ou
 * no E0139 do Gerar DAS. A consulta das declarações não traz valores.
 */
export const simplesSemValor = pgTable(
  "simples_sem_valor",
  {
    cliente: documento()
      .notNull()
      .references(() => clientes.cnpj),
    /** AAAA-MM */
    periodo: char({ length: 7 }).notNull(),
    registradoEm: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.cliente, t.periodo] })],
);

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
// Tarefas do escritório: equipe, catálogo de serviços, atribuições e tarefas
// (regras de prazo e recorrência em @zen/shared, tarefas.ts)
// ---------------------------------------------------------------------------

export const departamento = pgEnum("departamento", [
  "fiscal",
  "pessoal",
  "contabil",
  "societario",
  "outro",
]);
export const recorrencia = pgEnum("recorrencia", ["mensal", "trimestral", "anual"]);
export const statusTarefa = pgEnum("status_tarefa", [
  "pendente",
  "em_andamento",
  "concluida",
  "dispensada",
]);
export const baixaAutomatica = pgEnum("baixa_automatica", ["pgdas_declarado", "das_pago"]);

/** Quem recebe as tarefas. Sem login por enquanto: o e-mail ligará à conta depois. */
export const colaboradores = pgTable("colaboradores", {
  id: serial().primaryKey(),
  nome: text().notNull(),
  email: text(),
  departamento: departamento().notNull(),
  ativo: boolean().notNull().default(true),
  criadoEm: timestamp({ withTimezone: true }).notNull().defaultNow(),
});

/** Catálogo de serviços e obrigações (PGDAS-D, DCTFWeb, folha...). */
export const servicos = pgTable(
  "servicos",
  {
    id: serial().primaryKey(),
    /** Identificador estável (ex.: "PGDASD"); o catálogo padrão usa esses códigos. */
    codigo: text().notNull(),
    nome: text().notNull(),
    departamento: departamento().notNull(),
    recorrencia: recorrencia().notNull(),
    mesesAposCompetencia: smallint().notNull(),
    diaPrazo: smallint().notNull(),
    /** Só anual: mês da competência que gera a tarefa. */
    mesCompetenciaAnual: smallint(),
    checklist: text().array().notNull().default(sql`'{}'::text[]`),
    baixaAutomatica: baixaAutomatica(),
    ativo: boolean().notNull().default(true),
  },
  (t) => [uniqueIndex("servicos_codigo_idx").on(t.codigo)],
);

/** Qual cliente tem qual serviço, e quem cuida dele. */
export const clienteServicos = pgTable(
  "cliente_servicos",
  {
    cliente: documento().notNull(),
    servicoId: integer()
      .notNull()
      .references(() => servicos.id),
    responsavelId: integer().references(() => colaboradores.id),
    ativo: boolean().notNull().default(true),
  },
  (t) => [primaryKey({ columns: [t.cliente, t.servicoId] })],
);

/** Um serviço de um cliente numa competência. Gerada pelo POST /tarefas/gerar. */
export const tarefas = pgTable(
  "tarefas",
  {
    id: serial().primaryKey(),
    cliente: documento().notNull(),
    servicoId: integer()
      .notNull()
      .references(() => servicos.id),
    /** AAAA-MM */
    competencia: char({ length: 7 }).notNull(),
    prazo: date().notNull(),
    responsavelId: integer().references(() => colaboradores.id),
    status: statusTarefa().notNull().default("pendente"),
    /** [{ texto, feito }], copiado do catálogo na geração. */
    checklist: jsonb().notNull().default(sql`'[]'::jsonb`),
    observacao: text(),
    concluidaEm: timestamp({ withTimezone: true }),
    /** Nome de quem concluiu ou "Automática: …". */
    concluidaPor: text(),
    criadoEm: timestamp({ withTimezone: true }).notNull().defaultNow(),
    atualizadoEm: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("tarefas_cliente_servico_competencia_idx").on(
      t.cliente,
      t.servicoId,
      t.competencia,
    ),
    index("tarefas_competencia_idx").on(t.competencia),
  ],
);

// ---------------------------------------------------------------------------
// Sincronização de cliente com o Zen (fila pg-boss: a API pede, o worker do ingest faz)
// ---------------------------------------------------------------------------

export const statusSync = pgEnum("status_sync", ["na_fila", "rodando", "ok", "falhou"]);

/** Uma sincronização de cliente com o Zen (cadastro + notas), pedida no cadastro ou no botão. */
export const sincronizacoes = pgTable(
  "sincronizacoes",
  {
    id: serial().primaryKey(),
    cliente: documento().notNull(),
    /** "cadastro" (automático), "botao" (manual) , "abertura" (ao abrir o cliente) ou "agenda" (sincronização do mês). */
    origem: text().notNull(),
    status: statusSync().notNull().default("na_fila"),
    /** AAAA-MM-DD: de quando buscar as notas. */
    desde: date().notNull(),
    pedidoEm: timestamp({ withTimezone: true }).notNull().defaultNow(),
    iniciadoEm: timestamp({ withTimezone: true }),
    terminadoEm: timestamp({ withTimezone: true }),
    /** Só contagens (ResumoSincronizacao do @zen/shared). Nada de dado de cliente. */
    resumo: jsonb(),
    /** Mensagem já mascarada: sem token, CPF/CNPJ trocados por <doc>. */
    erro: text(),
  },
  (t) => [index("sincronizacoes_cliente_idx").on(t.cliente, t.pedidoEm)],
);

// ---------------------------------------------------------------------------
// Envio mensal da guia de parcelamento pelo WhatsApp (worker do ingest)
// ---------------------------------------------------------------------------

export const statusEnvio = pgEnum("status_envio", [
  "pendente",
  "enviado",
  "falhou",
  "sem_contato",
  "sem_guia",
]);

/**
 * Um envio da guia do mês de um parcelamento. Único por cliente + modalidade + mês +
 * ensaio: o worker nunca manda duas vezes a mesma guia (nem repete o ensaio).
 */
export const enviosGuia = pgTable(
  "envios_guia",
  {
    id: serial().primaryKey(),
    cliente: documento().notNull(),
    sistema: sistemaParcelamento().notNull(),
    numeroParcelamento: integer().notNull(),
    /** AAAA-MM da parcela enviada. */
    competencia: char({ length: 7 }).notNull(),
    /** true = mandado ao número de ensaio do escritório, não ao cliente. */
    ensaio: boolean().notNull(),
    status: statusEnvio().notNull().default("pendente"),
    /** Número que recebeu (só dígitos). */
    destino: text(),
    valor: numeric({ precision: 15, scale: 2, mode: "number" }),
    /** AAAA-MM das parcelas vencidas e não pagas no momento do envio. */
    mesesAtraso: text().array().notNull().default(sql`'{}'::text[]`),
    criadoEm: timestamp({ withTimezone: true }).notNull().defaultNow(),
    enviadoEm: timestamp({ withTimezone: true }),
    /** Mensagem já mascarada (sem token do Digisac, CPF/CNPJ trocados por <doc>). */
    erro: text(),
  },
  (t) => [uniqueIndex("envios_guia_unico_idx").on(t.cliente, t.sistema, t.competencia, t.ensaio)],
);

// ---------------------------------------------------------------------------
// Login do painel: usuários e sessões
// ---------------------------------------------------------------------------

/** Usuário do painel. A senha fica só como hash scrypt (formato em apps/api/src/services/senha.ts). */
export const usuarios = pgTable(
  "usuarios",
  {
    id: serial().primaryKey(),
    /** Sempre em minúsculas. */
    email: text().notNull(),
    nome: text().notNull(),
    senhaHash: text().notNull(),
    ativo: boolean().notNull().default(true),
    /** Vê e altera as configurações (ex.: certificado do escritório). */
    admin: boolean().notNull().default(false),
    criadoEm: timestamp({ withTimezone: true }).notNull().defaultNow(),
    ultimoLogin: timestamp({ withTimezone: true }),
  },
  (t) => [uniqueIndex("usuarios_email_idx").on(t.email)],
);

/**
 * Sessão de login. O navegador guarda o token; aqui fica só o SHA-256 dele, para um
 * vazamento do banco não dar acesso a ninguém.
 */
export const sessoes = pgTable(
  "sessoes",
  {
    tokenHash: char({ length: 64 }).primaryKey(),
    usuarioId: integer()
      .notNull()
      .references(() => usuarios.id, { onDelete: "cascade" }),
    criadaEm: timestamp({ withTimezone: true }).notNull().defaultNow(),
    expiraEm: timestamp({ withTimezone: true }).notNull(),
  },
  (t) => [index("sessoes_usuario_idx").on(t.usuarioId)],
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
export type NfseZenLinha = typeof nfseZen.$inferSelect;
export type NovaNfseZen = typeof nfseZen.$inferInsert;
export type NfseEventoLinha = typeof nfseEventos.$inferSelect;
export type NovoNfseEvento = typeof nfseEventos.$inferInsert;
export type ParcelamentoLinha = typeof parcelamentos.$inferSelect;
export type NovoParcelamento = typeof parcelamentos.$inferInsert;
export type SimplesOperacaoLinha = typeof simplesOperacoes.$inferSelect;
export type NovaSimplesOperacao = typeof simplesOperacoes.$inferInsert;
export type ColaboradorLinha = typeof colaboradores.$inferSelect;
export type ServicoLinha = typeof servicos.$inferSelect;
export type SincronizacaoLinha = typeof sincronizacoes.$inferSelect;
export type EnvioGuiaLinha = typeof enviosGuia.$inferSelect;
export type UsuarioLinha = typeof usuarios.$inferSelect;
export type TarefaLinha = typeof tarefas.$inferSelect;

/**
 * Débitos do MEI em dívida ativa (PGMEI, DIVIDAATIVA24), da sincronização do cliente.
 * Cada consulta de um ano substitui as linhas daquele ano.
 */
export const dividasMei = pgTable(
  "dividas_mei",
  {
    cliente: documento()
      .notNull()
      .references(() => clientes.cnpj),
    /** AAAA-MM */
    periodo: char({ length: 7 }).notNull(),
    /** INSS, ICMS, ISS. */
    tributo: text().notNull(),
    valor: numeric({ precision: 15, scale: 2, mode: "number" }).notNull(),
    /** União, estado ou município. */
    ente: text().notNull(),
    /** Texto da Receita, ex.: "ENVIADO A PFN". */
    situacao: text().notNull(),
    sincronizadoEm: sincronizadoEm(),
  },
  (t) => [primaryKey({ columns: [t.cliente, t.periodo, t.tributo] })],
);

export type DividaMeiLinha = typeof dividasMei.$inferSelect;

/** Documentos de arrecadação federais pagos (PAGTOWEB): DAS, DARF, DAE... */
export const pagamentos = pgTable(
  "pagamentos",
  {
    cliente: documento()
      .notNull()
      .references(() => clientes.cnpj),
    numeroDocumento: text().notNull(),
    /** "DAS", "DARF"... (descrição abreviada da Receita). */
    tipo: text(),
    codigoReceita: text(),
    /** AAAA-MM: período de apuração. */
    periodo: char({ length: 7 }),
    dataArrecadacao: date({ mode: "string" }),
    valorTotal: numeric({ precision: 15, scale: 2, mode: "number" }).notNull(),
    /** O documento como a Receita devolveu (desmembramentos, multa, juros). */
    detalhe: jsonb(),
    sincronizadoEm: sincronizadoEm(),
  },
  (t) => [
    primaryKey({ columns: [t.cliente, t.numeroDocumento] }),
    index("pagamentos_cliente_periodo_idx").on(t.cliente, t.periodo),
  ],
);

/**
 * Situação de cada mês do DAS-MEI pela tentativa de gerar a guia (o PGMEI não informa
 * pagamento): pago | aberto | nao_optante (regra em `situacaoMesMei`, @zen/shared).
 */
export const meiMeses = pgTable(
  "mei_meses",
  {
    cliente: documento()
      .notNull()
      .references(() => clientes.cnpj),
    /** AAAA-MM */
    periodo: char({ length: 7 }).notNull(),
    situacao: text().$type<"pago" | "aberto" | "nao_optante">().notNull(),
    /** Só em aberto: total e vencimento do DAS gerado na consulta. */
    valor: numeric({ precision: 15, scale: 2, mode: "number" }),
    vencimento: date({ mode: "string" }),
    consultadoEm: sincronizadoEm(),
  },
  (t) => [primaryKey({ columns: [t.cliente, t.periodo] })],
);

/**
 * DCTFWeb previdenciária por mês: se há recibo (declaração transmitida). Vem da consulta do
 * recibo (sincronização do cliente novo, mês anterior, ou botão no painel). Sem valores:
 * a API só devolve PDF. `aviso` = o que a Receita disse quando não havia recibo.
 */
export const dctfwebMeses = pgTable(
  "dctfweb_meses",
  {
    cliente: documento()
      .notNull()
      .references(() => clientes.cnpj),
    /** AAAA-MM */
    periodo: char({ length: 7 }).notNull(),
    declarada: boolean().notNull(),
    aviso: text(),
    /** Lidos do PDF do recibo (null se não leu ou se não há recibo). */
    numeroRecibo: text(),
    retificadora: boolean(),
    transmitidaEm: timestamp({ withTimezone: true }),
    /** Total dos débitos apurados no mês. */
    debitosApurados: numeric({ precision: 15, scale: 2, mode: "number" }),
    /** Total do saldo a pagar (o que vira guia). */
    saldoPagar: numeric({ precision: 15, scale: 2, mode: "number" }),
    /** { tributos: [{ tributo, debito, saldo }] (só os não zerados), origens: ["eSocial", ...] } */
    detalhe: jsonb(),
    consultadoEm: sincronizadoEm(),
  },
  (t) => [primaryKey({ columns: [t.cliente, t.periodo] })],
);

export type DctfwebMesLinha = typeof dctfwebMeses.$inferSelect;

export const tipoGuia = pgEnum("tipo_guia", [
  "das_simples",
  "das_mei",
  "parcelamento_simples",
  "parcelamento_mei",
  "dctfweb",
  /** GFD do FGTS Digital (portal, sem API); o tipo da guia (Mensal...) fica em `detalhe`. */
  "fgts",
]);
export const origemGuia = pgEnum("origem_guia", ["painel", "envio"]);

/**
 * Guias emitidas pelo sistema no Integra Contador (cada emissão é cobrada): DAS do Simples,
 * DAS-MEI e guias de parcelamento (no painel ou no envio automático do dia 10). O PDF não
 * fica guardado: gerar de novo é outra emissão. Nada aqui diz se a guia foi paga.
 * Parcelamento: `sistema` (modalidade) obrigatório e coerente com o tipo (modalidades *MEI só
 * em parcelamento_mei) e `numeroParcelamento` quando conhecido; DAS: sem `sistema`. Campos que a Receita não devolve (a guia de parcela só traz o PDF) ficam nulos.
 */
export const guias = pgTable(
  "guias",
  {
    id: serial().primaryKey(),
    cliente: documento()
      .notNull()
      .references(() => clientes.cnpj),
    tipo: tipoGuia().notNull(),
    sistema: sistemaParcelamento(),
    numeroParcelamento: integer(),
    /** AAAA-MM: mês de apuração (DAS) ou da parcela. */
    periodo: char({ length: 7 }).notNull(),
    numeroDocumento: text(),
    vencimento: date(),
    /** Até quando pode ser paga (multa e juros recalculados). */
    pagarAte: date(),
    principal: numeric({ precision: 15, scale: 2, mode: "number" }),
    multa: numeric({ precision: 15, scale: 2, mode: "number" }),
    juros: numeric({ precision: 15, scale: 2, mode: "number" }),
    total: numeric({ precision: 15, scale: 2, mode: "number" }),
    /** O que muda por tipo (ex.: composição INSS/ICMS/ISS do DAS-MEI). */
    detalhe: jsonb(),
    origem: origemGuia().notNull(),
    geradoPor: integer().references(() => usuarios.id),
    geradoEm: timestamp({ withTimezone: true }).notNull().defaultNow(),
    /** Quando foi mandada pelo WhatsApp (null = não enviada). */
    enviadaEm: timestamp({ withTimezone: true }),
    /** "real" (ao cliente) ou "ensaio" (ao número de ensaio). */
    enviadaModo: text().$type<"real" | "ensaio">(),
  },
  (t) => [
    index("guias_cliente_tipo_periodo_idx").on(t.cliente, t.tipo, t.periodo),
    check(
      "guias_sistema_coerente_com_tipo",
      sql`case ${t.tipo}
        when 'parcelamento_simples' then ${t.sistema} in ('PARCSN', 'PARCSN-ESP', 'PERTSN', 'RELPSN')
        when 'parcelamento_mei' then ${t.sistema} in ('PARCMEI', 'PARCMEI-ESP', 'PERTMEI', 'RELPMEI')
        else ${t.sistema} is null
      end`,
    ),
  ],
);

export type GuiaLinha = typeof guias.$inferSelect;
export type NovaGuia = typeof guias.$inferInsert;

const bytea = customType<{ data: Buffer; driverData: Buffer }>({ dataType: () => "bytea" });

/** Arquivos gerados guardados no próprio Postgres (armazenamento "banco", ver `arquivos.ts`). */
export const arquivos = pgTable("arquivos", {
  id: serial().primaryKey(),
  /** Nome sugerido para o download. */
  nome: text().notNull(),
  dados: bytea().notNull(),
  criadoEm: timestamp({ withTimezone: true }).notNull().defaultNow(),
});

/**
 * PDF guardado de uma guia. Só para as emitidas fora do pedido (FGTS: o robô roda no worker
 * e o painel baixa depois); as do SERPRO saem na hora e não ficam guardadas.
 */
export const guiasPdf = pgTable("guias_pdf", {
  guiaId: integer()
    .primaryKey()
    .references(() => guias.id, { onDelete: "cascade" }),
  pdf: bytea().notNull(),
});

/**
 * Pedido de emissão das guias do FGTS Digital (painel → fila `fgts-guias` → worker). As
 * linhas do resultado (sem o PDF; o PDF fica em `guias_pdf`) vão em `linhas`.
 */
export const fgtsEmissoes = pgTable(
  "fgts_emissoes",
  {
    id: serial().primaryKey(),
    cliente: documento()
      .notNull()
      .references(() => clientes.cnpj),
    /** AAAA-MM */
    competencia: char({ length: 7 }).notNull(),
    status: statusSync().notNull().default("na_fila"),
    /** Linhas do resultado (status, tipo, vencimento, valor, via, guiaId...). */
    linhas: jsonb(),
    erro: text(),
    pedidoPor: integer().references(() => usuarios.id),
    pedidoEm: timestamp({ withTimezone: true }).notNull().defaultNow(),
    terminadoEm: timestamp({ withTimezone: true }),
  },
  (t) => [index("fgts_emissoes_cliente_idx").on(t.cliente, t.pedidoEm)],
);

export type FgtsEmissaoLinha = typeof fgtsEmissoes.$inferSelect;

/**
 * Certificados digitais (A1, .pfx). O arquivo e a senha só entram aqui cifrados pelo KMS
 * do Infisical (`kms_key_id` = chave usada); o banco nunca vê o .pfx nem a senha em claro.
 * Os metadados (titular, validade, impressão digital) são lidos do certificado no upload,
 * para alertar o vencimento sem precisar decifrar nada.
 */
export const certificadosDigitais = pgTable(
  "certificados_digitais",
  {
    id: bigserial({ mode: "number" }).primaryKey(),
    /** Quem enviou o certificado. */
    usuarioId: integer()
      .notNull()
      .references(() => usuarios.id),
    /** Cliente dono do certificado; vazio = certificado do próprio escritório. */
    cliente: documento().references(() => clientes.cnpj),
    pfxCifrado: text().notNull(),
    senhaCifrada: text().notNull(),
    kmsKeyId: text(),
    /** CNPJ/CPF e nome do titular, tirados do certificado. */
    titularDocumento: documento(),
    titularNome: text(),
    emissor: text(),
    numeroSerie: text(),
    /** SHA-256 do certificado (DER): evita cadastrar o mesmo duas vezes. */
    impressaoDigital: char({ length: 64 }),
    validoDe: date(),
    validoAte: date().notNull(),
    dataUpload: timestamp({ withTimezone: true }).notNull().defaultNow(),
    /** ativo | substituido | revogado | vencido */
    status: varchar().notNull().default("ativo"),
    criadoEm: timestamp({ withTimezone: true }).notNull().defaultNow(),
    atualizadoEm: timestamp({ withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (t) => [
    uniqueIndex("certificados_impressao_idx").on(t.impressaoDigital),
    index("certificados_cliente_idx").on(t.cliente),
    index("certificados_validade_idx").on(t.validoAte),
  ],
);

export type CertificadoDigitalLinha = typeof certificadosDigitais.$inferSelect;

// ---------------------------------------------------------------------------
// Certidão federal (RFB/PGFN) pela Consulta CND do SERPRO: uma linha por consulta
// ---------------------------------------------------------------------------

export const situacaoCnd = pgEnum("situacao_cnd", [
  "emitida",
  "nao_emitida",
  "impeditiva",
  "nao_cadastrado",
]);

export const cndFederais = pgTable(
  "cnd_federais",
  {
    id: serial().primaryKey(),
    cliente: documento()
      .notNull()
      .references(() => clientes.cnpj),
    situacao: situacaoCnd().notNull(),
    /** Status da Consulta CND (1 encontrada, 2 emitida, 3, 4, 8). */
    status: integer().notNull(),
    mensagem: text(),
    /** negativa | positiva_efeito_negativa (só quando emitida). */
    tipo: text(),
    codigoControle: text(),
    emitidaEm: timestamp(),
    validaAte: date(),
    /** PDF da certidão (pública; ~80 KB). */
    pdf: bytea(),
    consultadaEm: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("cnd_federais_cliente_idx").on(t.cliente, t.consultadaEm)],
);

// ---------------------------------------------------------------------------
// Parcelamentos da PGFN (sem API): cadastrados no painel; a guia do mês sai pelo SISPAR,
// numa janela aberta pelo robô local, com o captcha resolvido por uma pessoa.
// ---------------------------------------------------------------------------

export const naturezaPgfn = pgEnum("natureza_pgfn", [
  "simples",
  "previdenciario",
  "demais",
  "outro",
]);

export const pgfnParcelamentos = pgTable(
  "pgfn_parcelamentos",
  {
    id: serial().primaryKey(),
    cliente: documento()
      .notNull()
      .references(() => clientes.cnpj),
    /** Número do parcelamento / conta da negociação no SISPAR. */
    numero: text().notNull(),
    natureza: naturezaPgfn().notNull(),
    observacao: text(),
    ativo: boolean().notNull().default(true),
    criadoPor: integer().references(() => usuarios.id),
    criadoEm: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("pgfn_parcelamentos_cliente_numero_idx").on(t.cliente, t.numero)],
);

/** Pedido de guia do mês de um parcelamento da PGFN (fila do robô local). */
export const pgfnEmissoes = pgTable(
  "pgfn_emissoes",
  {
    id: serial().primaryKey(),
    parcelamento: integer()
      .notNull()
      .references(() => pgfnParcelamentos.id, { onDelete: "cascade" }),
    /** AAAA-MM */
    competencia: char({ length: 7 }).notNull(),
    status: statusSync().notNull().default("na_fila"),
    /** Onde está o PDF: `local` (caminho absoluto no computador do robô) ou `r2` (chave no bucket). */
    armazenamento: text().$type<"local" | "r2" | "banco">(),
    /** Caminho do PDF no armazenamento (ver `arquivos.ts`). */
    arquivo: text(),
    erro: text(),
    /** Situação do mês lida no SISPAR (com_pendencias | mes_pago | mes_a_pagar; regra no @zen/shared). */
    situacao: text().$type<"com_pendencias" | "mes_pago" | "mes_a_pagar">(),
    /** Prestações em atraso: [{ prestacao, vencimento (dd/mm/aaaa), valor }]. */
    pendencias: jsonb().$type<{ prestacao: string; vencimento: string; valor: number }[]>(),
    /** Prestações sem pagamento na tabela do SISPAR (em atraso, a do mês e as seguintes). */
    parcelasRestantes: integer(),
    /** "Valor da Prestação" do quadro de emissão (com juros); × restantes = quanto falta. */
    valorPrestacao: numeric({ precision: 15, scale: 2, mode: "number" }),
    /** Cópia da tabela de prestações do SISPAR na consulta (PrestacaoSispar[] do @zen/shared). */
    prestacoes:
      jsonb().$type<
        {
          prestacao: string;
          vencimento: string;
          valor: number | null;
          saldo: number | null;
          pagamento: string | null;
        }[]
      >(),
    /** "Data da Adesão" lida no SISPAR (dd/mm/aaaa). */
    dataAdesao: text(),
    /** Pedido também das parcelas em atraso (cada uma vira outra linha, com o mês dela). */
    incluirPendentes: boolean().notNull().default(false),
    /** Guia mandada ao cliente (pelo robô ou marcada à mão no painel). */
    enviadaCliente: boolean().notNull().default(false),
    enviadaEm: timestamp({ withTimezone: true }),
    /** teste = foi para o número do escritório; real = para o cliente; manual = marcada no painel. */
    enviadaModo: text().$type<"teste" | "real" | "manual">(),
    pedidoPor: integer().references(() => usuarios.id),
    pedidoEm: timestamp({ withTimezone: true }).notNull().defaultNow(),
    terminadoEm: timestamp({ withTimezone: true }),
  },
  (t) => [index("pgfn_emissoes_parcelamento_idx").on(t.parcelamento, t.pedidoEm)],
);
