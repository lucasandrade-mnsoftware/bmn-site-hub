CREATE TYPE "public"."fonte_distribuicao" AS ENUM('nfe', 'cte', 'nfse');--> statement-breakpoint
CREATE TYPE "public"."papel_nfse" AS ENUM('prestador', 'tomador', 'intermediario');--> statement-breakpoint
CREATE TABLE "cursores_distribuicao" (
	"fonte" "fonte_distribuicao" NOT NULL,
	"documento" varchar(14) NOT NULL,
	"ult_nsu" bigint DEFAULT 0 NOT NULL,
	"proxima_consulta_apos" timestamp with time zone,
	"atualizado_em" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "cursores_distribuicao_fonte_documento_pk" PRIMARY KEY("fonte","documento")
);
--> statement-breakpoint
CREATE TABLE "nfse" (
	"cliente" varchar(14) NOT NULL,
	"chave" char(50) NOT NULL,
	"papel" "papel_nfse" NOT NULL,
	"numero" bigint NOT NULL,
	"situacao" smallint NOT NULL,
	"serie_dps" text NOT NULL,
	"numero_dps" text NOT NULL,
	"data_emissao" timestamp with time zone NOT NULL,
	"data_processamento" timestamp with time zone NOT NULL,
	"competencia" date NOT NULL,
	"prestador_documento" varchar(14),
	"prestador_nome" text,
	"tomador_documento" varchar(14),
	"tomador_nome" text,
	"intermediario_documento" varchar(14),
	"intermediario_nome" text,
	"codigo_servico" char(6) NOT NULL,
	"descricao_codigo_servico" text NOT NULL,
	"descricao_servico" text NOT NULL,
	"municipio_prestacao" char(7),
	"municipio_incidencia" char(7),
	"valor_servico" numeric(15, 2) NOT NULL,
	"valor_liquido" numeric(15, 2) NOT NULL,
	"base_calculo" numeric(15, 2),
	"aliquota" numeric(5, 2),
	"valor_iss" numeric(15, 2),
	"valor_retencoes" numeric(15, 2),
	"tributacao_iss" text NOT NULL,
	"iss_retido" boolean NOT NULL,
	"simples_nacional" text NOT NULL,
	"cancelada" boolean DEFAULT false NOT NULL,
	"nsu" bigint NOT NULL,
	"xml" text NOT NULL,
	"sincronizado_em" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "nfse_cliente_chave_pk" PRIMARY KEY("cliente","chave")
);
--> statement-breakpoint
CREATE TABLE "nfse_eventos" (
	"chave" char(50) NOT NULL,
	"tipo" char(6) NOT NULL,
	"sequencia" smallint NOT NULL,
	"data_evento" timestamp with time zone NOT NULL,
	"data_processamento" timestamp with time zone NOT NULL,
	"autor" varchar(14),
	"descricao" text,
	"motivo" text,
	"cancela" boolean NOT NULL,
	"nsu" bigint NOT NULL,
	"xml" text NOT NULL,
	"sincronizado_em" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "nfse_eventos_chave_tipo_sequencia_pk" PRIMARY KEY("chave","tipo","sequencia")
);
--> statement-breakpoint
CREATE INDEX "nfse_cliente_competencia_idx" ON "nfse" USING btree ("cliente","competencia");--> statement-breakpoint
CREATE INDEX "nfse_chave_idx" ON "nfse" USING btree ("chave");