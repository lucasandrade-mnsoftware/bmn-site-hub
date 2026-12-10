import type { NextRequest } from "next/server";

import { repassarApi } from "@/lib/api";

/** POST { senhaAtual, senhaNova } → troca a própria senha (a API confere a atual). */
export async function POST(req: NextRequest) {
  const corpo = (await req.json().catch(() => null)) as {
    senhaAtual?: unknown;
    senhaNova?: unknown;
  } | null;
  if (typeof corpo?.senhaAtual !== "string" || typeof corpo?.senhaNova !== "string") {
    return Response.json({ erro: "Informe a senha atual e a nova." }, { status: 400 });
  }
  return repassarApi("/auth/senha", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ senhaAtual: corpo.senhaAtual, senhaNova: corpo.senhaNova }),
  });
}
