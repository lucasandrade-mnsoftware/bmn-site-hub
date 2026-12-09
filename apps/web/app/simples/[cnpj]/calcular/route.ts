import type { NextRequest } from "next/server";

import { repassarApi } from "@/lib/api";

/**
 * POST PedidoCalculoSimples → CalculoSimples. Simulação: a declaração não é transmitida.
 * O corpo vai como veio; quem valida é a API (que descarta campo desconhecido).
 */
export async function POST(req: NextRequest, ctx: RouteContext<"/simples/[cnpj]/calcular">) {
  const { cnpj } = await ctx.params;
  const corpo = await req.json().catch(() => null);
  if (corpo === null || typeof corpo !== "object") {
    return Response.json({ erro: "Corpo inválido." }, { status: 400 });
  }
  return repassarApi(`/simples/${encodeURIComponent(cnpj)}/calcular`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(corpo),
  });
}
