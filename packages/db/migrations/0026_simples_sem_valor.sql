CREATE TABLE "simples_sem_valor" (
	"cliente" varchar(14) NOT NULL,
	"periodo" char(7) NOT NULL,
	"registrado_em" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "simples_sem_valor_cliente_periodo_pk" PRIMARY KEY("cliente","periodo")
);
--> statement-breakpoint
ALTER TABLE "simples_sem_valor" ADD CONSTRAINT "simples_sem_valor_cliente_clientes_cnpj_fk" FOREIGN KEY ("cliente") REFERENCES "public"."clientes"("cnpj") ON DELETE no action ON UPDATE no action;