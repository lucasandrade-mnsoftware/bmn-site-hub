import type { Db } from "@zen/db";
import type { ClienteIntegra } from "@zen/dfe-client";
import Fastify from "fastify";
import { rotasClientes } from "./routes/clientes.ts";
import { rotasNfse } from "./routes/nfse.ts";
import { rotasNotas } from "./routes/notas.ts";
import { rotasParcelamentos } from "./routes/parcelamentos.ts";
import { rotasSimples } from "./routes/simples.ts";
import { rotasTarefas } from "./routes/tarefas.ts";
import type { FilaSync } from "./services/fila.ts";
import type { FonteCnpj } from "./services/receita-cnpj.ts";

/**
 * Monta o servidor sem abrir a porta (os testes usam app.inject).
 * Ainda não há login: a API só escuta em 127.0.0.1 (ver src/index.ts).
 * `integra` é opcional: sem ele, só as rotas que emitem guia ficam indisponíveis.
 * `fonteCnpj` é opcional: sem ela, a consulta de CNPJ responde 503.
 * `fila` é opcional: sem ela, o cadastro não dispara a sincronização com o Zen.
 */
export function criarServidor(
  db: Db,
  opcoes: { log?: boolean; integra?: ClienteIntegra; fonteCnpj?: FonteCnpj; fila?: FilaSync } = {},
) {
  const app = Fastify({
    // Só método, rota e status no log; nada de corpo (dados de clientes).
    logger: opcoes.log ? { level: "info" } : false,
  });

  app.get("/saude", async () => ({ ok: true }));
  rotasNfse(app, db);
  rotasNotas(app, db);
  rotasParcelamentos(app, db, opcoes.integra);
  rotasSimples(app, db, opcoes.integra);
  rotasTarefas(app, db);
  rotasClientes(app, db, opcoes.fonteCnpj, opcoes.fila);

  return app;
}
