import type { NextRequest } from "next/server";

import { repassarApi } from "@/lib/api";

/** GET → PDF da guia da PGFN já emitida (lido do armazenamento; não abre o robô). */
export async function GET(
  _req: NextRequest,
  ctx: RouteContext<"/parcelamentos/pgfn/emissoes/[id]/pdf">,
) {
  const { id } = await ctx.params;
  if (!/^\d{1,9}$/.test(id)) return Response.json({ erro: "Emissão inválida." }, { status: 400 });
  return repassarApi(`/pgfn/emissoes/${id}/pdf`, { method: "GET" });
}
