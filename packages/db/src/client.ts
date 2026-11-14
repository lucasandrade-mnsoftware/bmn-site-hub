import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";

import * as schema from "./schema.ts";

/**
 * Abre um pool de conexões e devolve o cliente Drizzle tipado com as tabelas.
 * Quem chama passa a URL (vinda do ambiente) e fecha o pool ao terminar.
 */
export function createDb(url: string) {
  const pool = new Pool({ connectionString: url });
  const db = drizzle({ client: pool, schema, casing: "snake_case" });
  return { db, fechar: () => pool.end() };
}

export type Db = ReturnType<typeof createDb>["db"];
