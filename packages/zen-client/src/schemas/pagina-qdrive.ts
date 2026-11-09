import { z } from "zod";

/** Página das consultas do Q-Drive: { items: [...], metaData: { HasNextPage, ... } }. */
export function paginaQDrive<T extends z.ZodType>(item: T) {
  return z.object({
    items: z.array(item),
    metaData: z.object({ HasNextPage: z.boolean() }),
  });
}
