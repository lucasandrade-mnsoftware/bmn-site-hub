CREATE TYPE "public"."natureza_pgfn" AS ENUM('simples', 'previdenciario', 'demais', 'outro');--> statement-breakpoint
CREATE TABLE "pgfn_emissoes" (
	"id" serial PRIMARY KEY NOT NULL,
	"parcelamento" integer NOT NULL,
	"competencia" char(7) NOT NULL,
	"status" "status_sync" DEFAULT 'na_fila' NOT NULL,
	"arquivo" text,
	"erro" text,
	"pedido_por" integer,
	"pedido_em" timestamp with time zone DEFAULT now() NOT NULL,
	"terminado_em" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "pgfn_parcelamentos" (
	"id" serial PRIMARY KEY NOT NULL,
	"cliente" varchar(14) NOT NULL,
	"numero" text NOT NULL,
	"natureza" "natureza_pgfn" NOT NULL,
	"observacao" text,
	"ativo" boolean DEFAULT true NOT NULL,
	"criado_por" integer,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "pgfn_emissoes" ADD CONSTRAINT "pgfn_emissoes_parcelamento_pgfn_parcelamentos_id_fk" FOREIGN KEY ("parcelamento") REFERENCES "public"."pgfn_parcelamentos"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pgfn_emissoes" ADD CONSTRAINT "pgfn_emissoes_pedido_por_usuarios_id_fk" FOREIGN KEY ("pedido_por") REFERENCES "public"."usuarios"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pgfn_parcelamentos" ADD CONSTRAINT "pgfn_parcelamentos_cliente_clientes_cnpj_fk" FOREIGN KEY ("cliente") REFERENCES "public"."clientes"("cnpj") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pgfn_parcelamentos" ADD CONSTRAINT "pgfn_parcelamentos_criado_por_usuarios_id_fk" FOREIGN KEY ("criado_por") REFERENCES "public"."usuarios"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "pgfn_emissoes_parcelamento_idx" ON "pgfn_emissoes" USING btree ("parcelamento","pedido_em");--> statement-breakpoint
CREATE UNIQUE INDEX "pgfn_parcelamentos_cliente_numero_idx" ON "pgfn_parcelamentos" USING btree ("cliente","numero");