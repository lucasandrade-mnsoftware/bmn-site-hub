CREATE TYPE "public"."modelo_documento" AS ENUM('nfe', 'nfce', 'cte');--> statement-breakpoint
CREATE TYPE "public"."movimento" AS ENUM('entrada', 'saida');--> statement-breakpoint
CREATE TYPE "public"."situacao_certidao" AS ENUM('negativa', 'positiva');--> statement-breakpoint
CREATE TYPE "public"."tipo_solicitacao" AS ENUM('manual', 'automatica');--> statement-breakpoint
CREATE TABLE "certidoes" (
	"id" text PRIMARY KEY NOT NULL,
	"cnpj" varchar(14) NOT NULL,
	"cliente_id" text NOT NULL,
	"cliente_nome" text NOT NULL,
	"categoria_id" text NOT NULL,
	"categoria" text NOT NULL,
	"esfera" text NOT NULL,
	"protocolo" text NOT NULL,
	"data_emissao" date NOT NULL,
	"data_validade" date NOT NULL,
	"tipo_solicitacao" "tipo_solicitacao" NOT NULL,
	"situacao" "situacao_certidao" NOT NULL,
	"status" text NOT NULL,
	"arquivo_id" text NOT NULL,
	"conferida" boolean NOT NULL,
	"vigente" boolean NOT NULL,
	"sincronizado_em" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "clientes" (
	"cnpj" varchar(14) PRIMARY KEY NOT NULL,
	"codigo" text NOT NULL,
	"nome" text NOT NULL,
	"inscricao_estadual" text,
	"inscricao_municipal" text,
	"email" text,
	"telefone" text,
	"logradouro" text,
	"numero" integer,
	"complemento" text,
	"bairro" text,
	"cidade" text,
	"estado" text,
	"cep" text,
	"regime" integer,
	"grupos" text[] DEFAULT '{}'::text[] NOT NULL,
	"sincronizado_em" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "documentos_fiscais" (
	"cliente" varchar(14) NOT NULL,
	"chave" char(44) NOT NULL,
	"modelo" "modelo_documento" NOT NULL,
	"zen_id" text NOT NULL,
	"serie" integer NOT NULL,
	"numero" integer NOT NULL,
	"emitente_nome" text NOT NULL,
	"emitente_documento" varchar(14) NOT NULL,
	"destinatario_nome" text,
	"destinatario_documento" varchar(14),
	"valor" numeric(15, 2) NOT NULL,
	"data_emissao" date NOT NULL,
	"data_entrada" date,
	"cancelada" boolean NOT NULL,
	"movimento" "movimento" NOT NULL,
	"arquivo_id" text,
	"manifestacao" text,
	"operacao_id" text,
	"operacao_nome" text,
	"observacoes" text,
	"uf_inicio" char(2),
	"uf_fim" char(2),
	"placas" text,
	"finalidade" text,
	"sincronizado_em" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "documentos_fiscais_cliente_chave_pk" PRIMARY KEY("cliente","chave")
);
--> statement-breakpoint
CREATE INDEX "certidoes_cnpj_validade_idx" ON "certidoes" USING btree ("cnpj","data_validade");--> statement-breakpoint
CREATE INDEX "documentos_fiscais_cliente_emissao_idx" ON "documentos_fiscais" USING btree ("cliente","data_emissao");