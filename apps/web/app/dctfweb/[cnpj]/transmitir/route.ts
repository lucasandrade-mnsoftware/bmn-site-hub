import type { NextRequest } from "next/server";

import { repassarApi } from "@/lib/api";

/** POST { periodo, confirmacao } → transmite a DCTFWeb em andamento (só admin; a API confere). */
export async function POST(req: NextRequest, ctx: RouteContext<"/dctfweb/[cnpj]/transmitir">) {
  const { cnpj } = await ctx.params;
  return repassarApi(`/dctfweb/${encodeURIComponent(cnpj)}/transmitir`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: await req.text(),
  });
}
