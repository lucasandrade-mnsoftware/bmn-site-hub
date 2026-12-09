import type { Metadata } from "next";
import Link from "next/link";
import { unstable_rethrow } from "next/navigation";
import { Suspense } from "react";

import { FormCliente } from "@/components/form-cliente";
import { CabecalhoPagina, Cartao } from "@/components/ui";
import { ApiIndisponivel } from "@/lib/api";
import { listarEquipe } from "@/lib/dados";

export const metadata: Metadata = { title: "Novo cliente" };

export default function PaginaNovoCliente() {
  return (
    <>
      <Link
        href="/clientes"
        className="mb-4 inline-block text-sm font-medium text-turquesa hover:underline"
      >
        ← Clientes
      </Link>
      <CabecalhoPagina
        titulo="Novo cliente"
        descricao="Digite o CNPJ e busque na Receita: os campos são preenchidos e você ajusta o que precisar antes de salvar."
      />
      <Cartao>
        <div className="p-5">
          <Suspense fallback={<div className="h-64 animate-pulse rounded-xl bg-papel" />}>
            <Conteudo />
          </Suspense>
        </div>
      </Cartao>
    </>
  );
}

async function Conteudo() {
  const resultado = await listarEquipe().then(
    (equipe) => ({ equipe }),
    (erro: unknown) => {
      // Deixa passar o redirecionamento para /login (sessão vencida).
      unstable_rethrow(erro);
      return { erro };
    },
  );
  if ("erro" in resultado) {
    const { erro } = resultado;
    return (
      <p className="py-6 text-center text-sm text-critico">
        {erro instanceof ApiIndisponivel
          ? "A API não está rodando. Inicie com: pnpm dev"
          : erro instanceof Error
            ? erro.message
            : String(erro)}
      </p>
    );
  }
  return <FormCliente modo="novo" equipe={resultado.equipe} />;
}
