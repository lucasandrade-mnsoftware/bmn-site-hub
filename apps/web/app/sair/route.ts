import { cookies } from "next/headers";
import type { NextRequest } from "next/server";

import { COOKIE_SESSAO, repassarApi } from "@/lib/api";

/**
 * Endereço público do painel. Atrás do proxy do Easypanel, req.url é o interno
 * (localhost:80); o domínio de verdade vem nos cabeçalhos X-Forwarded-*. Localmente não há
 * proxy e req.url já é o certo.
 */
function origemPublica(req: NextRequest): string {
  const host = req.headers.get("x-forwarded-host")?.split(",")[0]?.trim();
  if (!host) return new URL(req.url).origin;
  const proto = req.headers.get("x-forwarded-proto")?.split(",")[0]?.trim() || "https";
  return `${proto}://${host}`;
}

/** Sair: encerra a sessão na API, apaga o cookie e volta para o login. */
export async function POST(req: NextRequest) {
  await repassarApi("/auth/sair", { method: "POST" }).catch(() => null);
  (await cookies()).delete(COOKIE_SESSAO);
  return Response.redirect(`${origemPublica(req)}/login`, 303);
}
