import type { NextRequest } from "next/server";

import { repassarApi } from "@/lib/api";

/**
 * POST { periodo: "AAAA-MM", detalhamento?: boolean } → recibo (e o detalhamento, se pedido) em
 * base64. Consulta cobrada no Integra; o detalhamento é consultado e lido sempre.
 */
export async function POST(req: NextRequest, ctx: RouteContext<"/dctfweb/[cnpj]/recibo">) {
  const { cnpj } = await ctx.params;
  const corpo = (await req.json().catch(() => null)) as {
    periodo?: unknown;
    detalhamento?: unknown;
  } | null;
  const periodo = typeof corpo?.periodo === "string" ? corpo.periodo : "";
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(periodo)) {
    return Response.json({ erro: "Informe o mês (AAAA-MM)." }, { status: 400 });
  }
  return repassarApi(`/dctfweb/${encodeURIComponent(cnpj)}/recibo`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ periodo, detalhamento: corpo?.detalhamento === true }),
  });
}
