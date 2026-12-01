CREATE TABLE "nfse_zen" (
	"cliente" varchar(14) NOT NULL,
	"zen_id" text NOT NULL,
	"numero" text NOT NULL,
	"papel" "papel_nfse" NOT NULL,
	"prestador_nome" text NOT NULL,
	"prestador_documento" varchar(14) NOT NULL,
	"tomador_nome" text,
	"tomador_documento" varchar(14),
	"data_emissao" date NOT NULL,
	"competencia" date NOT NULL,
	"valor_liquido" numeric(15, 2) NOT NULL,
	"municipio" text,
	"xml_padrao_id" text,
	"xml_original_id" text,
	"pdf_id" text,
	"cancelada" boolean NOT NULL,
	"sincronizado_em" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "nfse_zen_cliente_zen_id_pk" PRIMARY KEY("cliente","zen_id")
);
--> statement-breakpoint
CREATE INDEX "nfse_zen_cliente_emissao_idx" ON "nfse_zen" USING btree ("cliente","data_emissao");