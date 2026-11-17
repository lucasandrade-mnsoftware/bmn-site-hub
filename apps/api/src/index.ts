/**
 * API do dashboard. Lê só do banco: não conhece o certificado nem o token do Zen.
 *
 *   pnpm --filter @zen/api dev     # recarrega ao salvar
 */
import { createDb } from "@zen/db";
import { criarServidor } from "./servidor.ts";

const { DATABASE_URL, API_PORT = "3333" } = process.env;
if (!DATABASE_URL) {
  console.error("Defina DATABASE_URL no .env.");
  process.exit(1);
}

const { db, fechar } = createDb(DATABASE_URL);
const app = criarServidor(db, { log: true });
app.addHook("onClose", async () => fechar());

// Só na máquina local enquanto não houver login.
await app.listen({ host: "127.0.0.1", port: Number(API_PORT) });

for (const sinal of ["SIGINT", "SIGTERM"] as const) {
  process.once(sinal, () => void app.close().then(() => process.exit(0)));
}
