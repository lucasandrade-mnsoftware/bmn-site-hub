import type { NextRequest } from "next/server";

import { repassarApi } from "@/lib/api";

/**
 * Repasse do navegador para o apps/api, só para as rotas da agenda de tarefas e do
 * cadastro de clientes, do upload de certificados (incluindo a consulta pública de CNPJ em /receita, que não grava).
 * As rotas cobradas (Integra) têm Route Handlers próprios.
 */
const PERMITIDOS = new Set([
  "tarefas",
  "equipe",
  "servicos",
  "atribuicoes",
  "clientes",
  "receita",
  "certificados",
  // Só admin (a API confere e responde 403 para colaborador).
  "usuarios",
  // FGTS: só publica o pedido na fila (o robô roda no worker).
  "fgts",
  // PGFN: cadastro do parcelamento e pedido de guia (janela local, captcha por uma pessoa).
  "pgfn",
]);

async function repassar(req: NextRequest, ctx: RouteContext<"/painel-api/[...caminho]">) {
  const { caminho } = await ctx.params;
  if (!caminho[0] || !PERMITIDOS.has(caminho[0]) || caminho.some((p) => !/^[\w-]+$/.test(p))) {
    return Response.json({ erro: "Rota não permitida." }, { status: 404 });
  }
  const corpo = req.method === "GET" ? undefined : await req.text();
  return repassarApi(`/${caminho.join("/")}${req.nextUrl.search}`, {
    method: req.method,
    headers: corpo ? { "Content-Type": "application/json" } : undefined,
    body: corpo || undefined,
  });
}

export const GET = repassar;
export const POST = repassar;
export const PATCH = repassar;
export const PUT = repassar;
