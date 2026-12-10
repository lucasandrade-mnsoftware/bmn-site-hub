import { cookies } from "next/headers";
import { COOKIE_SESSAO, repassarApi } from "@/lib/api";

/** Sair: encerra a sessão na API, apaga o cookie e volta para o login. */
export async function POST() {
  await repassarApi("/auth/sair", { method: "POST" }).catch(() => null);
  (await cookies()).delete(COOKIE_SESSAO);
  // Endereço relativo: atrás do proxy do Easypanel, req.url é o interno (localhost:80),
  // e o navegador iria para lá. Relativo, ele completa com o domínio em que está.
  return new Response(null, { status: 303, headers: { Location: "/login" } });
}
