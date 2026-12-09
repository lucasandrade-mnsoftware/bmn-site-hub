CREATE TYPE "public"."status_envio" AS ENUM('pendente', 'enviado', 'falhou', 'sem_contato', 'sem_guia');--> statement-breakpoint
CREATE TABLE "envios_guia" (
	"id" serial PRIMARY KEY NOT NULL,
	"cliente" varchar(14) NOT NULL,
	"sistema" "sistema_parcelamento" NOT NULL,
	"numero_parcelamento" integer NOT NULL,
	"competencia" char(7) NOT NULL,
	"ensaio" boolean NOT NULL,
	"status" "status_envio" DEFAULT 'pendente' NOT NULL,
	"destino" text,
	"valor" numeric(15, 2),
	"meses_atraso" text[] DEFAULT '{}'::text[] NOT NULL,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	"enviado_em" timestamp with time zone,
	"erro" text
);
--> statement-breakpoint
CREATE UNIQUE INDEX "envios_guia_unico_idx" ON "envios_guia" USING btree ("cliente","sistema","competencia","ensaio");