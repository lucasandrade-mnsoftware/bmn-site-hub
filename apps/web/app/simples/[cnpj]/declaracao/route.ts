import type { NextRequest } from "next/server";

import { repassarApi } from "@/lib/api";

/** POST { periodo, documento: "declaracao" | "recibo" } → PDF (consulta cobrada no Integra). */
export async function POST(req: NextRequest, ctx: RouteContext<"/simples/[cnpj]/declaracao">) {
  const { cnpj } = await ctx.params;
  const corpo = (await req.json().catch(() => null)) as {
    periodo?: unknown;
    documento?: unknown;
  } | null;
  const periodo = typeof corpo?.periodo === "string" ? corpo.periodo : "";
  const documento = corpo?.documento;
  if (
    !/^\d{4}-(0[1-9]|1[0-2])$/.test(periodo) ||
    (documento !== "declaracao" && documento !== "recibo")
  ) {
    return Response.json({ erro: "Informe o mês e o documento." }, { status: 400 });
  }
  return repassarApi(`/simples/${encodeURIComponent(cnpj)}/declaracao`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ periodo, documento }),
  });
}
