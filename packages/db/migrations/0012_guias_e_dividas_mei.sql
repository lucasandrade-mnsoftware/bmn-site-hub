CREATE TYPE "public"."origem_guia" AS ENUM('painel', 'envio');--> statement-breakpoint
CREATE TYPE "public"."tipo_guia" AS ENUM('das_simples', 'das_mei', 'parcelamento_simples', 'parcelamento_mei');--> statement-breakpoint
CREATE TABLE "dividas_mei" (
	"cliente" varchar(14) NOT NULL,
	"periodo" char(7) NOT NULL,
	"tributo" text NOT NULL,
	"valor" numeric(15, 2) NOT NULL,
	"ente" text NOT NULL,
	"situacao" text NOT NULL,
	"sincronizado_em" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "dividas_mei_cliente_periodo_tributo_pk" PRIMARY KEY("cliente","periodo","tributo")
);
--> statement-breakpoint
CREATE TABLE "guias" (
	"id" serial PRIMARY KEY NOT NULL,
	"cliente" varchar(14) NOT NULL,
	"tipo" "tipo_guia" NOT NULL,
	"sistema" "sistema_parcelamento",
	"numero_parcelamento" integer,
	"periodo" char(7) NOT NULL,
	"numero_documento" text,
	"vencimento" date,
	"pagar_ate" date,
	"principal" numeric(15, 2),
	"multa" numeric(15, 2),
	"juros" numeric(15, 2),
	"total" numeric(15, 2),
	"detalhe" jsonb,
	"origem" "origem_guia" NOT NULL,
	"gerado_por" integer,
	"gerado_em" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "guias_sistema_coerente_com_tipo" CHECK (case "guias"."tipo"
        when 'parcelamento_simples' then "guias"."sistema" in ('PARCSN', 'PARCSN-ESP', 'PERTSN', 'RELPSN')
        when 'parcelamento_mei' then "guias"."sistema" in ('PARCMEI', 'PARCMEI-ESP', 'PERTMEI', 'RELPMEI')
        else "guias"."sistema" is null
      end)
);
--> statement-breakpoint
ALTER TABLE "dividas_mei" ADD CONSTRAINT "dividas_mei_cliente_clientes_cnpj_fk" FOREIGN KEY ("cliente") REFERENCES "public"."clientes"("cnpj") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "guias" ADD CONSTRAINT "guias_cliente_clientes_cnpj_fk" FOREIGN KEY ("cliente") REFERENCES "public"."clientes"("cnpj") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "guias" ADD CONSTRAINT "guias_gerado_por_usuarios_id_fk" FOREIGN KEY ("gerado_por") REFERENCES "public"."usuarios"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "guias_cliente_tipo_periodo_idx" ON "guias" USING btree ("cliente","tipo","periodo");