import type { NextRequest } from "next/server";

import { repassarApi } from "@/lib/api";

/** POST → consulta a certidão federal agora (Consulta CND do SERPRO; cobrada). */
export async function POST(_req: NextRequest, ctx: RouteContext<"/clientes/[cnpj]/cnd">) {
  const { cnpj } = await ctx.params;
  return repassarApi(`/clientes/${encodeURIComponent(cnpj)}/cnd`, { method: "POST" });
}
