import type { NextRequest } from "next/server";

import { repassarApi } from "@/lib/api";

/** POST { periodo } → saldo a pagar por sistema de origem (declaração completa, cobrada). */
export async function POST(req: NextRequest, ctx: RouteContext<"/dctfweb/[cnpj]/declaracao">) {
  const { cnpj } = await ctx.params;
  const corpo = (await req.json().catch(() => null)) as { periodo?: unknown } | null;
  const periodo = typeof corpo?.periodo === "string" ? corpo.periodo : "";
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(periodo)) {
    return Response.json({ erro: "Informe o mês (AAAA-MM)." }, { status: 400 });
  }
  return repassarApi(`/dctfweb/${encodeURIComponent(cnpj)}/declaracao`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ periodo }),
  });
}
