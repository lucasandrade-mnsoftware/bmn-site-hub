/**
 * Checagem otimista de login (Next 16: "proxy", antigo middleware): sem o cookie de sessão,
 * manda para /login. Quem confere de verdade se a sessão vale é a API, em toda requisição.
 */
import { type NextRequest, NextResponse } from "next/server";

const COOKIE_SESSAO = "bmn_sessao";

export function proxy(req: NextRequest) {
  const { pathname, search } = req.nextUrl;

  // CSRF: o painel roda em *.easypanel.host (domínio compartilhado), onde SameSite=Lax não
  // basta. Pedido que muda dado só vale vindo da própria origem.
  if (!["GET", "HEAD", "OPTIONS"].includes(req.method)) {
    const origem = req.headers.get("origin");
    const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host");
    if (origem && (!host || new URL(origem).host !== host)) {
      return NextResponse.json({ erro: "Origem não permitida." }, { status: 403 });
    }
  }
  const aberta = pathname === "/login" || pathname.startsWith("/login/");
  const temSessao = Boolean(req.cookies.get(COOKIE_SESSAO)?.value);

  if (!temSessao && !aberta) {
    const destino = new URL("/login", req.url);
    if (pathname !== "/") destino.searchParams.set("para", `${pathname}${search}`);
    return NextResponse.redirect(destino);
  }
  return NextResponse.next();
}

export const config = {
  // Tudo, menos arquivos estáticos do Next e da pasta public.
  matcher: ["/((?!_next/static|_next/image|icon.svg|favicon.ico|logo-.*\\.svg).*)"],
};
