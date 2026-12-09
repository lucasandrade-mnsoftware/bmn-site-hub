import { cookies } from "next/headers";
import type { NextRequest } from "next/server";

import { COOKIE_SESSAO, repassarApi } from "@/lib/api";

/** Sair: encerra a sessão na API, apaga o cookie e volta para o login. */
export async function POST(req: NextRequest) {
  await repassarApi("/auth/sair", { method: "POST" }).catch(() => null);
  (await cookies()).delete(COOKIE_SESSAO);
  return Response.redirect(new URL("/login", req.url), 303);
}
