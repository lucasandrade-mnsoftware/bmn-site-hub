CREATE TYPE "public"."regime_tributario" AS ENUM('mei', 'simples', 'presumido', 'real', 'outro');--> statement-breakpoint
ALTER TABLE "clientes" ALTER COLUMN "codigo" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "clientes" ALTER COLUMN "numero" SET DATA TYPE text;--> statement-breakpoint
ALTER TABLE "clientes" ADD COLUMN "nome_fantasia" text;--> statement-breakpoint
ALTER TABLE "clientes" ADD COLUMN "municipio_ibge" char(7);--> statement-breakpoint
ALTER TABLE "clientes" ADD COLUMN "situacao_cadastral" text;--> statement-breakpoint
ALTER TABLE "clientes" ADD COLUMN "data_abertura" date;--> statement-breakpoint
ALTER TABLE "clientes" ADD COLUMN "cnae" text;--> statement-breakpoint
ALTER TABLE "clientes" ADD COLUMN "cnae_descricao" text;--> statement-breakpoint
ALTER TABLE "clientes" ADD COLUMN "receita_consultada_em" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "clientes" ADD COLUMN "regime_tributario" "regime_tributario";--> statement-breakpoint
ALTER TABLE "clientes" ADD COLUMN "tem_funcionarios" boolean;--> statement-breakpoint
ALTER TABLE "clientes" ADD COLUMN "contribuinte_icms" boolean;--> statement-breakpoint
ALTER TABLE "clientes" ADD COLUMN "contribuinte_iss" boolean;--> statement-breakpoint
ALTER TABLE "clientes" ADD COLUMN "procuracao_ecac" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "clientes" ADD COLUMN "procuracao_ecac_validade" date;--> statement-breakpoint
ALTER TABLE "clientes" ADD COLUMN "procuracao_adn" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "clientes" ADD COLUMN "aut_xml" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "clientes" ADD COLUMN "certificado_validade" date;--> statement-breakpoint
ALTER TABLE "clientes" ADD COLUMN "ativo" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "clientes" ADD COLUMN "data_entrada" date;--> statement-breakpoint
ALTER TABLE "clientes" ADD COLUMN "data_saida" date;--> statement-breakpoint
ALTER TABLE "clientes" ADD COLUMN "responsavel_fiscal_id" integer;--> statement-breakpoint
ALTER TABLE "clientes" ADD COLUMN "responsavel_pessoal_id" integer;--> statement-breakpoint
ALTER TABLE "clientes" ADD COLUMN "responsavel_contabil_id" integer;--> statement-breakpoint
ALTER TABLE "clientes" ADD COLUMN "email_envio" text;--> statement-breakpoint
ALTER TABLE "clientes" ADD COLUMN "whatsapp_envio" text;--> statement-breakpoint
ALTER TABLE "clientes" ADD COLUMN "observacoes" text;--> statement-breakpoint
ALTER TABLE "clientes" ADD CONSTRAINT "clientes_responsavel_fiscal_id_colaboradores_id_fk" FOREIGN KEY ("responsavel_fiscal_id") REFERENCES "public"."colaboradores"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "clientes" ADD CONSTRAINT "clientes_responsavel_pessoal_id_colaboradores_id_fk" FOREIGN KEY ("responsavel_pessoal_id") REFERENCES "public"."colaboradores"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "clientes" ADD CONSTRAINT "clientes_responsavel_contabil_id_colaboradores_id_fk" FOREIGN KEY ("responsavel_contabil_id") REFERENCES "public"."colaboradores"("id") ON DELETE no action ON UPDATE no action;