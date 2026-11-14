import { existsSync } from "node:fs";

import { defineConfig } from "drizzle-kit";

// Os comandos do drizzle-kit rodam a partir de packages/db; o .env fica na raiz.
// Em produção não há .env: a DATABASE_URL vem do ambiente.
if (existsSync("../../.env")) process.loadEnvFile("../../.env");

const url = process.env.DATABASE_URL;
if (!url) throw new Error("DATABASE_URL ausente no .env da raiz.");

export default defineConfig({
  dialect: "postgresql",
  schema: "./src/schema.ts",
  // Migrations geradas: arquivos .sql para ler e versionar; não edite à mão.
  out: "./migrations",
  // Colunas em camelCase no TypeScript viram snake_case no banco (dataEmissao → data_emissao).
  casing: "snake_case",
  dbCredentials: { url },
  strict: true,
  verbose: true,
});
