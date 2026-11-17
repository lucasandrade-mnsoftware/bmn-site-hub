import type { Db } from "@zen/db";
import Fastify from "fastify";
import { rotasNfse } from "./routes/nfse.ts";

/**
 * Monta o servidor sem abrir a porta (os testes usam app.inject).
 * Ainda não há login: a API só escuta em 127.0.0.1 (ver src/index.ts).
 */
export function criarServidor(db: Db, opcoes: { log?: boolean } = {}) {
  const app = Fastify({
    // Só método, rota e status no log; nada de corpo (dados de clientes).
    logger: opcoes.log ? { level: "info" } : false,
  });

  app.get("/saude", async () => ({ ok: true }));
  rotasNfse(app, db);

  return app;
}
