import { ehSistemaParcelamento } from "@zen/shared";
import type { NextRequest } from "next/server";

import { repassarApi } from "@/lib/api";

/** POST { sistema, parcela: "AAAA-MM" } → PDF do DAS (emissão cobrada no Integra). */
export async function POST(req: NextRequest, ctx: RouteContext<"/parcelamentos/[cnpj]/guia">) {
  const { cnpj } = await ctx.params;
  const corpo = (await req.json().catch(() => null)) as { sistema?: unknown; parcela?: unknown };
  const sistema = typeof corpo?.sistema === "string" ? corpo.sistema : "";
  const parcela = typeof corpo?.parcela === "string" ? corpo.parcela : "";
  if (!ehSistemaParcelamento(sistema) || !/^\d{4}-(0[1-9]|1[0-2])$/.test(parcela)) {
    return Response.json({ erro: "Informe a modalidade e a parcela (AAAA-MM)." }, { status: 400 });
  }
  return repassarApi(
    `/parcelamentos/${encodeURIComponent(cnpj)}/${encodeURIComponent(sistema)}/guia`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ parcela }),
    },
  );
}
