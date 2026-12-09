/**
 * Acesso ao apps/api, só no servidor (Server Components e Route Handlers). API_URL não tem
 * o prefixo NEXT_PUBLIC_, então nunca vai para o navegador.
 *
 * Login: o token da sessão fica no cookie httpOnly COOKIE_SESSAO (o JavaScript do navegador
 * não lê) e é repassado à API como `Authorization: Bearer`. Sessão inválida → /login.
 */
import { cookies } from "next/headers";
import { redirect } from "next/navigation";

const API_URL = process.env.API_URL ?? "http://127.0.0.1:3333";

export const COOKIE_SESSAO = "bmn_sessao";

export class ApiIndisponivel extends Error {}

async function cabecalhoSessao(): Promise<Record<string, string>> {
  const token = (await cookies()).get(COOKIE_SESSAO)?.value;
  return token ? { Authorization: `Bearer ${token}` } : {};
}

export async function buscarApi<T>(caminho: string): Promise<T> {
  let resposta: Response;
  try {
    resposta = await fetch(`${API_URL}${caminho}`, { headers: await cabecalhoSessao() });
  } catch (erro) {
    throw new ApiIndisponivel(`Não foi possível falar com a API em ${API_URL}.`, { cause: erro });
  }
  // Sessão vencida ou inválida: volta para o login.
  if (resposta.status === 401) redirect("/login");
  if (!resposta.ok) throw new Error(`A API respondeu ${resposta.status} em ${caminho}.`);
  return (await resposta.json()) as T;
}

/**
 * Repassa uma chamada à API e devolve a resposta como veio (status, tipo e corpo), para
 * os Route Handlers que o navegador chama (ex.: download da guia em PDF).
 */
export async function repassarApi(caminho: string, init: RequestInit): Promise<Response> {
  let resposta: Response;
  try {
    resposta = await fetch(`${API_URL}${caminho}`, {
      ...init,
      headers: {
        ...(init.headers as Record<string, string> | undefined),
        ...(await cabecalhoSessao()),
      },
      cache: "no-store",
    });
  } catch {
    return Response.json(
      { erro: "A API não está rodando. Inicie com: pnpm --filter @zen/api dev" },
      { status: 503 },
    );
  }
  const cabecalhos = new Headers();
  for (const nome of ["content-type", "content-disposition", "cache-control"]) {
    const valor = resposta.headers.get(nome);
    if (valor) cabecalhos.set(nome, valor);
  }
  return new Response(resposta.body, { status: resposta.status, headers: cabecalhos });
}

/** Chamada direta à API sem sessão (só o login usa). */
export async function chamarApiSemSessao(caminho: string, init: RequestInit): Promise<Response> {
  return fetch(`${API_URL}${caminho}`, { ...init, cache: "no-store" });
}

export type UsuarioAtual = { id: number; email: string; nome: string; admin: boolean };

/**
 * Quem está logado, ou null (sem sessão ou API fora). Não redireciona: serve para partes
 * da tela que aparecem também no /login (ex.: a engrenagem da barra lateral).
 */
export async function usuarioAtual(): Promise<UsuarioAtual | null> {
  const cabecalho = await cabecalhoSessao();
  if (!cabecalho.Authorization) return null;
  try {
    const r = await fetch(`${API_URL}/auth/eu`, { headers: cabecalho, cache: "no-store" });
    return r.ok ? ((await r.json()) as UsuarioAtual) : null;
  } catch {
    return null;
  }
}
