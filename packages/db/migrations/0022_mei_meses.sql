CREATE TABLE "mei_meses" (
	"cliente" varchar(14) NOT NULL,
	"periodo" char(7) NOT NULL,
	"situacao" text NOT NULL,
	"valor" numeric(15, 2),
	"vencimento" date,
	"consultado_em" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "mei_meses_cliente_periodo_pk" PRIMARY KEY("cliente","periodo")
);
--> statement-breakpoint
ALTER TABLE "mei_meses" ADD CONSTRAINT "mei_meses_cliente_clientes_cnpj_fk" FOREIGN KEY ("cliente") REFERENCES "public"."clientes"("cnpj") ON DELETE no action ON UPDATE no action;