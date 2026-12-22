CREATE TABLE "arquivos" (
	"id" serial PRIMARY KEY NOT NULL,
	"nome" text NOT NULL,
	"dados" "bytea" NOT NULL,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL
);
