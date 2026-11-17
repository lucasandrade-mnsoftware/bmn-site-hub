import { ehSistemaParcelamento } from "@zen/shared";
import type { NextRequest } from "next/server";

import { repassarApi } from "@/lib/api";

/** POST ?sistema=PARCSN → parcelas que podem ter guia (consulta cobrada no Integra). */
export async function POST(req: NextRequest, ctx: RouteContext<"/parcelamentos/[cnpj]/parcelas">) {
  const { cnpj } = await ctx.params;
  const sistema = req.nextUrl.searchParams.get("sistema") ?? "";
  if (!ehSistemaParcelamento(sistema)) {
    return Response.json({ erro: "Modalidade desconhecida" }, { status: 400 });
  }
  return repassarApi(
    `/parcelamentos/${encodeURIComponent(cnpj)}/${encodeURIComponent(sistema)}/parcelas`,
    { method: "POST" },
  );
}
