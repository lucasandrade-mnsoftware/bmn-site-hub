import type { NextRequest } from "next/server";

import { repassarApi } from "@/lib/api";

/** GET → PDF guardado da guia do FGTS (não roda o robô de novo). */
export async function GET(_req: NextRequest, ctx: RouteContext<"/fgts/guias/[id]/pdf">) {
  const { id } = await ctx.params;
  if (!/^\d{1,9}$/.test(id)) return Response.json({ erro: "Guia inválida." }, { status: 400 });
  return repassarApi(`/fgts/guias/${id}/pdf`, { method: "GET" });
}
