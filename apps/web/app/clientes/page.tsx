import type { Metadata } from "next";
import Link from "next/link";
import { unstable_rethrow } from "next/navigation";
import { Suspense } from "react";

import { ListaClientes } from "@/components/lista-clientes";
import { CabecalhoPagina, Cartao } from "@/components/ui";
import { ApiIndisponivel } from "@/lib/api";
import { listarClientesCadastrados } from "@/lib/dados";

export const metadata: Metadata = { title: "Clientes" };

export default function PaginaClientes() {
  return (
    <>
      <div className="flex flex-wrap items-start justify-between gap-4">
        <CabecalhoPagina
          titulo="Clientes"
          descricao="Cadastro das empresas atendidas. O painel manda: o Zen só completa campos vazios."
        />
        <Link
          href="/clientes/novo"
          className="rounded-full bg-turquesa px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-oceano-claro"
        >
          Novo cliente
        </Link>
      </div>
      <Cartao>
        <Suspense fallback={<div className="h-64 animate-pulse rounded-xl bg-papel" />}>
          <Conteudo />
        </Suspense>
      </Cartao>
    </>
  );
}

async function Conteudo() {
  const resultado = await listarClientesCadastrados().then(
    (clientes) => ({ clientes }),
    (erro: unknown) => {
      // Deixa passar o redirecionamento para /login (sessão vencida).
      unstable_rethrow(erro);
      return { erro };
    },
  );
  if ("erro" in resultado) {
    const { erro } = resultado;
    return (
      <div className="px-6 py-10 text-center text-sm text-suave">
        <p className="font-medium text-critico">Não foi possível carregar os clientes.</p>
        <p className="mt-1">
          {erro instanceof ApiIndisponivel
            ? "A API não está rodando. Inicie com: pnpm dev"
            : erro instanceof Error
              ? erro.message
              : String(erro)}
        </p>
      </div>
    );
  }
  if (resultado.clientes.length === 0) {
    return (
      <div className="px-6 py-10 text-center text-sm text-suave">
        <p>Nenhum cliente cadastrado ainda.</p>
        <p className="mt-1">
          <Link href="/clientes/novo" className="font-medium text-turquesa hover:underline">
            Cadastre pelo CNPJ
          </Link>{" "}
          (os dados vêm da Receita) ou traga do Zen com sync:clientes.
        </p>
      </div>
    );
  }
  return <ListaClientes clientes={resultado.clientes} />;
}
