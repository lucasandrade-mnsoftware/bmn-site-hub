import type { NextRequest } from "next/server";

import { repassarApi } from "@/lib/api";

/**
 * POST { periodo: "AAAA-MM", origens?: number[], enviar?: boolean } → recibo e guia da DCTFWeb em base64 (cobrados
 * no Integra). `origens` = sistemas de origem da guia (vazio = todas); a API valida os códigos.
 */
export async function POST(req: NextRequest, ctx: RouteContext<"/dctfweb/[cnpj]/guia">) {
  const { cnpj } = await ctx.params;
  const corpo = (await req.json().catch(() => null)) as {
    periodo?: unknown;
    origens?: unknown;
    detalhamento?: unknown;
    enviar?: unknown;
  } | null;
  const origens = Array.isArray(corpo?.origens)
    ? corpo.origens.filter((o): o is number => Number.isInteger(o))
    : [];
  const periodo = typeof corpo?.periodo === "string" ? corpo.periodo : "";
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(periodo)) {
    return Response.json({ erro: "Informe o mês (AAAA-MM)." }, { status: 400 });
  }
  return repassarApi(`/dctfweb/${encodeURIComponent(cnpj)}/guia`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      periodo,
      ...(origens.length > 0 ? { origens } : {}),
      detalhamento: corpo?.detalhamento === true,
      // "Mandar pro cliente": o worker manda a guia pelo WhatsApp.
      ...(corpo?.enviar === true ? { enviar: true } : {}),
    }),
  });
}
