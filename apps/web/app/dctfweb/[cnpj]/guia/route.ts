import type { NextRequest } from "next/server";

import { repassarApi } from "@/lib/api";

/** POST { periodo: "AAAA-MM" } → recibo e guia da DCTFWeb em base64 (cobrados no Integra). */
export async function POST(req: NextRequest, ctx: RouteContext<"/dctfweb/[cnpj]/guia">) {
  const { cnpj } = await ctx.params;
  const corpo = (await req.json().catch(() => null)) as { periodo?: unknown } | null;
  const periodo = typeof corpo?.periodo === "string" ? corpo.periodo : "";
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(periodo)) {
    return Response.json({ erro: "Informe o mês (AAAA-MM)." }, { status: 400 });
  }
  return repassarApi(`/dctfweb/${encodeURIComponent(cnpj)}/guia`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ periodo }),
  });
}
