export const FILA_SYNC_CLIENTE = "sync-cliente";

export type PedidoSyncCliente = {
  /** CNPJ/CPF sem máscara. */
  cnpj: string;
  /** AAAA-MM-DD: de quando buscar as notas. */
  desde: string;
  /** Quem pediu: "cadastro" (automático) ou "botao" (manual na ficha). */
  origem: "cadastro" | "botao";
};
