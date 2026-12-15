import type { NextRequest } from "next/server";

import { repassarApi } from "@/lib/api";

/** GET → PDF guardado da certidão federal (não consulta de novo). */
export async function GET(_req: NextRequest, ctx: RouteContext<"/clientes/[cnpj]/cnd/[id]/pdf">) {
  const { cnpj, id } = await ctx.params;
  if (!/^\d{1,9}$/.test(id)) return Response.json({ erro: "Certidão inválida." }, { status: 400 });
  return repassarApi(`/clientes/${encodeURIComponent(cnpj)}/cnd/${id}/pdf`, { method: "GET" });
}
