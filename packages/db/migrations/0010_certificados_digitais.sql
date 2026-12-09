CREATE TABLE "certificados_digitais" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"usuario_id" integer NOT NULL,
	"cliente" varchar(14),
	"pfx_cifrado" text NOT NULL,
	"senha_cifrada" text NOT NULL,
	"kms_key_id" text,
	"titular_documento" varchar(14),
	"titular_nome" text,
	"emissor" text,
	"numero_serie" text,
	"impressao_digital" char(64),
	"valido_de" date,
	"valido_ate" date NOT NULL,
	"data_upload" timestamp with time zone DEFAULT now() NOT NULL,
	"status" varchar DEFAULT 'ativo' NOT NULL,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	"atualizado_em" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "certificados_digitais" ADD CONSTRAINT "certificados_digitais_usuario_id_usuarios_id_fk" FOREIGN KEY ("usuario_id") REFERENCES "public"."usuarios"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "certificados_digitais" ADD CONSTRAINT "certificados_digitais_cliente_clientes_cnpj_fk" FOREIGN KEY ("cliente") REFERENCES "public"."clientes"("cnpj") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "certificados_impressao_idx" ON "certificados_digitais" USING btree ("impressao_digital");--> statement-breakpoint
CREATE INDEX "certificados_cliente_idx" ON "certificados_digitais" USING btree ("cliente");--> statement-breakpoint
CREATE INDEX "certificados_validade_idx" ON "certificados_digitais" USING btree ("valido_ate");