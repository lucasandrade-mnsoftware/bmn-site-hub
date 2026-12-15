CREATE TABLE "fgts_emissoes" (
	"id" serial PRIMARY KEY NOT NULL,
	"cliente" varchar(14) NOT NULL,
	"competencia" char(7) NOT NULL,
	"status" "status_sync" DEFAULT 'na_fila' NOT NULL,
	"linhas" jsonb,
	"erro" text,
	"pedido_por" integer,
	"pedido_em" timestamp with time zone DEFAULT now() NOT NULL,
	"terminado_em" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "guias_pdf" (
	"guia_id" integer PRIMARY KEY NOT NULL,
	"pdf" "bytea" NOT NULL
);
--> statement-breakpoint
ALTER TABLE "fgts_emissoes" ADD CONSTRAINT "fgts_emissoes_cliente_clientes_cnpj_fk" FOREIGN KEY ("cliente") REFERENCES "public"."clientes"("cnpj") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fgts_emissoes" ADD CONSTRAINT "fgts_emissoes_pedido_por_usuarios_id_fk" FOREIGN KEY ("pedido_por") REFERENCES "public"."usuarios"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "guias_pdf" ADD CONSTRAINT "guias_pdf_guia_id_guias_id_fk" FOREIGN KEY ("guia_id") REFERENCES "public"."guias"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "fgts_emissoes_cliente_idx" ON "fgts_emissoes" USING btree ("cliente","pedido_em");