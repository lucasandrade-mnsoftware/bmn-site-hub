ALTER TABLE "dctfweb_meses" ADD COLUMN "numero_recibo" text;--> statement-breakpoint
ALTER TABLE "dctfweb_meses" ADD COLUMN "retificadora" boolean;--> statement-breakpoint
ALTER TABLE "dctfweb_meses" ADD COLUMN "transmitida_em" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "dctfweb_meses" ADD COLUMN "debitos_apurados" numeric(15, 2);--> statement-breakpoint
ALTER TABLE "dctfweb_meses" ADD COLUMN "saldo_pagar" numeric(15, 2);--> statement-breakpoint
ALTER TABLE "dctfweb_meses" ADD COLUMN "detalhe" jsonb;