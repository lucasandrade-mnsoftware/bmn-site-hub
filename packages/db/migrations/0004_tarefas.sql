CREATE TYPE "public"."baixa_automatica" AS ENUM('pgdas_declarado', 'das_pago');--> statement-breakpoint
CREATE TYPE "public"."departamento" AS ENUM('fiscal', 'pessoal', 'contabil', 'societario', 'outro');--> statement-breakpoint
CREATE TYPE "public"."recorrencia" AS ENUM('mensal', 'trimestral', 'anual');--> statement-breakpoint
CREATE TYPE "public"."status_tarefa" AS ENUM('pendente', 'em_andamento', 'concluida', 'dispensada');--> statement-breakpoint
CREATE TABLE "cliente_servicos" (
	"cliente" varchar(14) NOT NULL,
	"servico_id" integer NOT NULL,
	"responsavel_id" integer,
	"ativo" boolean DEFAULT true NOT NULL,
	CONSTRAINT "cliente_servicos_cliente_servico_id_pk" PRIMARY KEY("cliente","servico_id")
);
--> statement-breakpoint
CREATE TABLE "colaboradores" (
	"id" serial PRIMARY KEY NOT NULL,
	"nome" text NOT NULL,
	"email" text,
	"departamento" "departamento" NOT NULL,
	"ativo" boolean DEFAULT true NOT NULL,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "servicos" (
	"id" serial PRIMARY KEY NOT NULL,
	"codigo" text NOT NULL,
	"nome" text NOT NULL,
	"departamento" "departamento" NOT NULL,
	"recorrencia" "recorrencia" NOT NULL,
	"meses_apos_competencia" smallint NOT NULL,
	"dia_prazo" smallint NOT NULL,
	"mes_competencia_anual" smallint,
	"checklist" text[] DEFAULT '{}'::text[] NOT NULL,
	"baixa_automatica" "baixa_automatica",
	"ativo" boolean DEFAULT true NOT NULL
);
--> statement-breakpoint
CREATE TABLE "tarefas" (
	"id" serial PRIMARY KEY NOT NULL,
	"cliente" varchar(14) NOT NULL,
	"servico_id" integer NOT NULL,
	"competencia" char(7) NOT NULL,
	"prazo" date NOT NULL,
	"responsavel_id" integer,
	"status" "status_tarefa" DEFAULT 'pendente' NOT NULL,
	"checklist" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"observacao" text,
	"concluida_em" timestamp with time zone,
	"concluida_por" text,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	"atualizado_em" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "cliente_servicos" ADD CONSTRAINT "cliente_servicos_servico_id_servicos_id_fk" FOREIGN KEY ("servico_id") REFERENCES "public"."servicos"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cliente_servicos" ADD CONSTRAINT "cliente_servicos_responsavel_id_colaboradores_id_fk" FOREIGN KEY ("responsavel_id") REFERENCES "public"."colaboradores"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tarefas" ADD CONSTRAINT "tarefas_servico_id_servicos_id_fk" FOREIGN KEY ("servico_id") REFERENCES "public"."servicos"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tarefas" ADD CONSTRAINT "tarefas_responsavel_id_colaboradores_id_fk" FOREIGN KEY ("responsavel_id") REFERENCES "public"."colaboradores"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "servicos_codigo_idx" ON "servicos" USING btree ("codigo");--> statement-breakpoint
CREATE UNIQUE INDEX "tarefas_cliente_servico_competencia_idx" ON "tarefas" USING btree ("cliente","servico_id","competencia");--> statement-breakpoint
CREATE INDEX "tarefas_competencia_idx" ON "tarefas" USING btree ("competencia");