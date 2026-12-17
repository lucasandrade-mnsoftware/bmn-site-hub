import type { Db } from "@zen/db";
import type { FastifyInstance } from "fastify";
import { listarCertidoesClientes, visaoGeral } from "../services/visao-geral.ts";

/** Resumo do escritório e certidões federais dos clientes ativos (só leitura do banco). */
export function rotasVisaoGeral(app: FastifyInstance, db: Db) {
  app.get("/visao-geral", async () => visaoGeral(db));
  app.get("/certidoes", async () => listarCertidoesClientes(db));
}
