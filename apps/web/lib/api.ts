/**
 * Acesso ao apps/api, só no servidor (Server Components). API_URL não tem o prefixo
 * NEXT_PUBLIC_, então nunca vai para o navegador.
 */
const API_URL = process.env.API_URL ?? "http://127.0.0.1:3333";

export class ApiIndisponivel extends Error {}

export async function buscarApi<T>(caminho: string): Promise<T> {
  let resposta: Response;
  try {
    resposta = await fetch(`${API_URL}${caminho}`);
  } catch (erro) {
    throw new ApiIndisponivel(`Não foi possível falar com a API em ${API_URL}.`, { cause: erro });
  }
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
    resposta = await fetch(`${API_URL}${caminho}`, { ...init, cache: "no-store" });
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
