CREATE TYPE "public"."situacao_cnd" AS ENUM('emitida', 'nao_emitida', 'impeditiva', 'nao_cadastrado');--> statement-breakpoint
CREATE TABLE "cnd_federais" (
	"id" serial PRIMARY KEY NOT NULL,
	"cliente" varchar(14) NOT NULL,
	"situacao" "situacao_cnd" NOT NULL,
	"status" integer NOT NULL,
	"mensagem" text,
	"tipo" text,
	"codigo_controle" text,
	"emitida_em" timestamp,
	"valida_ate" date,
	"pdf" "bytea",
	"consultada_em" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "cnd_federais" ADD CONSTRAINT "cnd_federais_cliente_clientes_cnpj_fk" FOREIGN KEY ("cliente") REFERENCES "public"."clientes"("cnpj") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "cnd_federais_cliente_idx" ON "cnd_federais" USING btree ("cliente","consultada_em");