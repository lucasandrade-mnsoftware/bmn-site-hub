import type { NextRequest } from "next/server";

import { repassarApi } from "@/lib/api";

/** POST { ano } → consulta o PGDAS-D do ano na Receita e grava (botão "Atualizar da Receita"). */
export async function POST(req: NextRequest, ctx: RouteContext<"/simples/[cnpj]/atualizar">) {
  const { cnpj } = await ctx.params;
  const corpo = (await req.json().catch(() => null)) as { ano?: unknown } | null;
  const ano = Number(corpo?.ano);
  if (!Number.isInteger(ano) || ano < 2018 || ano > 2100) {
    return Response.json({ erro: "Ano inválido." }, { status: 400 });
  }
  return repassarApi(`/simples/${encodeURIComponent(cnpj)}/atualizar`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ ano }),
  });
}
