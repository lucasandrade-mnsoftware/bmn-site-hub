import type { NextRequest } from "next/server";

import { repassarApi } from "@/lib/api";

/** POST { numeroDas } → PDF do extrato do DAS (consulta cobrada no Integra). */
export async function POST(req: NextRequest, ctx: RouteContext<"/simples/[cnpj]/extrato">) {
  const { cnpj } = await ctx.params;
  const corpo = (await req.json().catch(() => null)) as { numeroDas?: unknown } | null;
  const numeroDas = typeof corpo?.numeroDas === "string" ? corpo.numeroDas : "";
  if (!/^\d{17}$/.test(numeroDas)) {
    return Response.json({ erro: "Número do DAS inválido." }, { status: 400 });
  }
  return repassarApi(`/simples/${encodeURIComponent(cnpj)}/extrato`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ numeroDas }),
  });
}
