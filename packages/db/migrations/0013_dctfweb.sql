ALTER TYPE "public"."tipo_guia" ADD VALUE 'dctfweb';--> statement-breakpoint
CREATE TABLE "dctfweb_meses" (
	"cliente" varchar(14) NOT NULL,
	"periodo" char(7) NOT NULL,
	"declarada" boolean NOT NULL,
	"aviso" text,
	"consultado_em" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "dctfweb_meses_cliente_periodo_pk" PRIMARY KEY("cliente","periodo")
);
--> statement-breakpoint
ALTER TABLE "dctfweb_meses" ADD CONSTRAINT "dctfweb_meses_cliente_clientes_cnpj_fk" FOREIGN KEY ("cliente") REFERENCES "public"."clientes"("cnpj") ON DELETE no action ON UPDATE no action;