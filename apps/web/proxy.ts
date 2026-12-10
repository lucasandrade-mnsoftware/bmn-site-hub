/**
 * Checagem otimista de login (Next 16: "proxy", antigo middleware): sem o cookie de sessão,
 * manda para /login. Quem confere de verdade se a sessão vale é a API, em toda requisição.
 */
import { type NextRequest, NextResponse } from "next/server";

const COOKIE_SESSAO = "bmn_sessao";

export function proxy(req: NextRequest) {
  const { pathname, search } = req.nextUrl;
  const aberta = pathname === "/login" || pathname.startsWith("/login/");
  const temSessao = Boolean(req.cookies.get(COOKIE_SESSAO)?.value);

  if (!temSessao && !aberta) {
    // Endereço relativo: atrás do proxy do Easypanel, req.url é o interno (localhost:80).
    const destino =
      pathname === "/"
        ? "/login"
        : `/login?${new URLSearchParams({ para: `${pathname}${search}` })}`;
    return new NextResponse(null, { status: 307, headers: { Location: destino } });
  }
  return NextResponse.next();
}

export const config = {
  // Tudo, menos arquivos estáticos do Next e da pasta public.
  matcher: ["/((?!_next/static|_next/image|icon.svg|favicon.ico|logo-.*\\.svg).*)"],
};
