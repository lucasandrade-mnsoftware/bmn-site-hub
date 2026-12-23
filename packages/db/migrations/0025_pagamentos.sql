CREATE TABLE "pagamentos" (
	"cliente" varchar(14) NOT NULL,
	"numero_documento" text NOT NULL,
	"tipo" text,
	"codigo_receita" text,
	"periodo" char(7),
	"data_arrecadacao" date,
	"valor_total" numeric(15, 2) NOT NULL,
	"detalhe" jsonb,
	"sincronizado_em" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "pagamentos_cliente_numero_documento_pk" PRIMARY KEY("cliente","numero_documento")
);
--> statement-breakpoint
ALTER TABLE "pagamentos" ADD CONSTRAINT "pagamentos_cliente_clientes_cnpj_fk" FOREIGN KEY ("cliente") REFERENCES "public"."clientes"("cnpj") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "pagamentos_cliente_periodo_idx" ON "pagamentos" USING btree ("cliente","periodo");