ALTER TABLE "pgfn_emissoes" ADD COLUMN "enviada_cliente" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "pgfn_emissoes" ADD COLUMN "enviada_em" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "pgfn_emissoes" ADD COLUMN "enviada_modo" text;