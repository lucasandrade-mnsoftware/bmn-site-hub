import { cookies } from "next/headers";
import type { NextRequest } from "next/server";

import { COOKIE_SESSAO, chamarApiSemSessao } from "@/lib/api";

/** Login: confere na API e guarda o token num cookie httpOnly (o navegador não lê). */
export async function POST(req: NextRequest) {
  const corpo = (await req.json().catch(() => null)) as { email?: string; senha?: string } | null;
  if (!corpo?.email || !corpo.senha) {
    return Response.json({ erro: "Informe e-mail e senha." }, { status: 400 });
  }
  let r: Response;
  try {
    r = await chamarApiSemSessao("/auth/entrar", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: corpo.email, senha: corpo.senha }),
    });
  } catch {
    return Response.json({ erro: "A API não está rodando." }, { status: 503 });
  }
  const dados = (await r.json().catch(() => null)) as {
    token?: string;
    expiraEm?: string;
    erro?: string;
  } | null;
  if (!r.ok || !dados?.token || !dados.expiraEm) {
    return Response.json({ erro: dados?.erro ?? "Não foi possível entrar." }, { status: r.status });
  }
  (await cookies()).set(COOKIE_SESSAO, dados.token, {
    httpOnly: true,
    // Em produção (HTTPS) o cookie só trafega cifrado.
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    expires: new Date(dados.expiraEm),
  });
  return Response.json({ ok: true });
}
