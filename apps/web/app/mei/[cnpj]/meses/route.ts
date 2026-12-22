import type { NextRequest } from "next/server";

import { repassarApi } from "@/lib/api";

/** POST → consulta os últimos 12 meses do DAS-MEI (pago, em aberto ou não optante). */
export async function POST(_req: NextRequest, ctx: RouteContext<"/mei/[cnpj]/meses">) {
  const { cnpj } = await ctx.params;
  return repassarApi(`/mei/${encodeURIComponent(cnpj)}/meses`, { method: "POST" });
}
