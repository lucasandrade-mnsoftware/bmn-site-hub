CREATE TABLE "simples_consultas" (
	"cliente" varchar(14) NOT NULL,
	"ano" smallint NOT NULL,
	"sincronizado_em" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "simples_consultas_cliente_ano_pk" PRIMARY KEY("cliente","ano")
);
--> statement-breakpoint
CREATE TABLE "simples_operacoes" (
	"cliente" varchar(14) NOT NULL,
	"declaracao" boolean NOT NULL,
	"numero" char(17) NOT NULL,
	"periodo" char(7) NOT NULL,
	"tipo" text NOT NULL,
	"data" timestamp with time zone NOT NULL,
	"malha" text,
	"das_pago" boolean,
	"sincronizado_em" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "simples_operacoes_cliente_declaracao_numero_pk" PRIMARY KEY("cliente","declaracao","numero")
);
--> statement-breakpoint
CREATE INDEX "simples_operacoes_cliente_periodo_idx" ON "simples_operacoes" USING btree ("cliente","periodo");