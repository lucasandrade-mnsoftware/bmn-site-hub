CREATE TYPE "public"."sistema_parcelamento" AS ENUM('PARCSN', 'PARCSN-ESP', 'PERTSN', 'RELPSN', 'PARCMEI', 'PARCMEI-ESP', 'PERTMEI', 'RELPMEI');--> statement-breakpoint
CREATE TABLE "parcelamentos" (
	"cliente" varchar(14) NOT NULL,
	"sistema" "sistema_parcelamento" NOT NULL,
	"numero" integer NOT NULL,
	"data_pedido" date NOT NULL,
	"situacao" text NOT NULL,
	"data_situacao" date NOT NULL,
	"parcelas_pagas" smallint,
	"valor_pago" numeric(15, 2),
	"ultima_parcela_paga" char(7),
	"ultimo_pagamento" date,
	"valor_ultima_parcela" numeric(15, 2),
	"detalhe" jsonb,
	"detalhado_em" timestamp with time zone,
	"sincronizado_em" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "parcelamentos_cliente_sistema_numero_pk" PRIMARY KEY("cliente","sistema","numero")
);
