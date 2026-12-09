/**
 * Publicação de pedidos na fila do pg-boss. A API não tem o token do Zen: ela só deixa o
 * pedido; o worker do ingest (`apps/ingest/src/worker.ts`) faz o trabalho.
 * Nos testes, `criarServidor` recebe uma FilaSync falsa que só guarda os pedidos.
 */
import { FILA_SYNC_CLIENTE, type PedidoSyncCliente } from "@zen/shared";
import { PgBoss } from "pg-boss";

export type FilaSync = {
  /** Devolve false se já havia um pedido esperando para o mesmo CNPJ (descartado). */
  pedir(pedido: PedidoSyncCliente): Promise<boolean>;
};

/** Liga o pg-boss no mesmo Postgres e garante a fila (mesma política que o worker cria). */
export async function criarFilaPgBoss(
  databaseUrl: string,
): Promise<{ fila: FilaSync; fechar: () => Promise<void> }> {
  const boss = new PgBoss(databaseUrl);
  boss.on("error", (e) => console.error(`[fila] ${e.message}`));
  await boss.start();
  if (!(await boss.getQueue(FILA_SYNC_CLIENTE))) {
    await boss.createQueue(FILA_SYNC_CLIENTE, { policy: "short", retryLimit: 2, retryDelay: 60 });
  }
  return {
    fila: {
      async pedir(pedido) {
        // singletonKey + política "short": um pedido esperando por CNPJ.
        const id = await boss.send(FILA_SYNC_CLIENTE, pedido, { singletonKey: pedido.cnpj });
        return id !== null;
      },
    },
    fechar: () => boss.stop({ graceful: true, timeout: 10_000 }),
  };
}
