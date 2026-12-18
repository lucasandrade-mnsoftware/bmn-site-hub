/**
 * Publicação de pedidos nas filas do pg-boss. A API não tem o token do Zen nem o Chromium:
 * ela só deixa o pedido; o worker do ingest (`apps/ingest/src/worker.ts`) faz o trabalho.
 * Nos testes, `criarServidor` recebe filas falsas que só guardam os pedidos.
 */
import {
  FILA_FGTS,
  FILA_PGFN_PARCELA,
  FILA_SYNC_CLIENTE,
  type PedidoFgts,
  type PedidoPgfnParcela,
  type PedidoSyncCliente,
} from "@zen/shared";
import { PgBoss } from "pg-boss";

export type FilaSync = {
  /** Devolve false se já havia um pedido esperando para o mesmo CNPJ (descartado). */
  pedir(pedido: PedidoSyncCliente): Promise<boolean>;
};

export type FilaFgts = {
  /** Devolve false se já havia um pedido esperando para o mesmo CNPJ e competência. */
  pedir(pedido: PedidoFgts): Promise<boolean>;
};

export type FilaPgfn = {
  pedir(pedido: PedidoPgfnParcela): Promise<boolean>;
};

/** Liga o pg-boss no mesmo Postgres e garante as filas (mesmas políticas que o worker cria). */
export async function criarFilaPgBoss(databaseUrl: string): Promise<{
  fila: FilaSync;
  filaFgts: FilaFgts;
  filaPgfn: FilaPgfn;
  fechar: () => Promise<void>;
}> {
  const boss = new PgBoss(databaseUrl);
  boss.on("error", (e) => console.error(`[fila] ${e.message}`));
  await boss.start();
  if (!(await boss.getQueue(FILA_SYNC_CLIENTE))) {
    await boss.createQueue(FILA_SYNC_CLIENTE, { policy: "short", retryLimit: 2, retryDelay: 60 });
  }
  if (!(await boss.getQueue(FILA_FGTS))) {
    // Robô no portal: sem nova tentativa automática (cada tentativa abre o gov.br de novo).
    await boss.createQueue(FILA_FGTS, { policy: "short", retryLimit: 0 });
  }
  if (!(await boss.getQueue(FILA_PGFN_PARCELA))) {
    // Janela com captcha resolvido por uma pessoa: sem nova tentativa automática.
    await boss.createQueue(FILA_PGFN_PARCELA, { retryLimit: 0 });
  }
  return {
    fila: {
      async pedir(pedido) {
        // singletonKey + política "short": um pedido esperando por CNPJ.
        const id = await boss.send(FILA_SYNC_CLIENTE, pedido, { singletonKey: pedido.cnpj });
        return id !== null;
      },
    },
    filaFgts: {
      async pedir(pedido) {
        const id = await boss.send(FILA_FGTS, pedido, {
          singletonKey: `${pedido.cnpj}:${pedido.competencia}`,
        });
        return id !== null;
      },
    },
    filaPgfn: {
      async pedir(pedido) {
        return (await boss.send(FILA_PGFN_PARCELA, pedido)) !== null;
      },
    },
    fechar: () => boss.stop({ graceful: true, timeout: 10_000 }),
  };
}
