CREATE TYPE "public"."status_sync" AS ENUM('na_fila', 'rodando', 'ok', 'falhou');--> statement-breakpoint
CREATE TABLE "sincronizacoes" (
	"id" serial PRIMARY KEY NOT NULL,
	"cliente" varchar(14) NOT NULL,
	"origem" text NOT NULL,
	"status" "status_sync" DEFAULT 'na_fila' NOT NULL,
	"desde" date NOT NULL,
	"pedido_em" timestamp with time zone DEFAULT now() NOT NULL,
	"iniciado_em" timestamp with time zone,
	"terminado_em" timestamp with time zone,
	"resumo" jsonb,
	"erro" text
);
--> statement-breakpoint
CREATE INDEX "sincronizacoes_cliente_idx" ON "sincronizacoes" USING btree ("cliente","pedido_em");