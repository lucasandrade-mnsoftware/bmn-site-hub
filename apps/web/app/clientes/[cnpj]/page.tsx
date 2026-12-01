import { NOME_REGIME } from "@zen/shared";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import { FormCliente } from "@/components/form-cliente";
import { CabecalhoPagina, Cartao, Etiqueta } from "@/components/ui";
import { ApiIndisponivel } from "@/lib/api";
import { listarEquipe, obterCliente } from "@/lib/dados";
import { documento } from "@/lib/formatar";

export const metadata: Metadata = { title: "Cadastro do cliente" };

type Props = PageProps<"/clientes/[cnpj]">;

export default function PaginaCliente({ params }: Props) {
  return (
    <>
      <Link
        href="/clientes"
        className="mb-4 inline-block text-sm font-medium text-turquesa hover:underline"
      >
        ← Clientes
      </Link>
      {/* O CNPJ só existe na requisição: fica dentro do Suspense. */}
      <Suspense fallback={<div className="h-96 animate-pulse rounded-2xl bg-white" />}>
        <Conteudo params={params} />
      </Suspense>
    </>
  );
}

async function Conteudo({ params }: Pick<Props, "params">) {
  const { cnpj } = await params;
  const resultado = await Promise.all([obterCliente(cnpj), listarEquipe()]).then(
    ([cliente, equipe]) => ({ cliente, equipe }),
    (erro: unknown) => ({ erro }),
  );
  if ("erro" in resultado) {
    const { erro } = resultado;
    return (
      <Cartao>
        <div className="px-6 py-10 text-center text-sm text-suave">
          <p className="font-medium text-critico">Não foi possível carregar o cliente.</p>
          <p className="mt-1">
            {erro instanceof ApiIndisponivel
              ? "A API não está rodando. Inicie com: pnpm dev"
              : erro instanceof Error
                ? erro.message
                : String(erro)}
          </p>
        </div>
      </Cartao>
    );
  }
  const { cliente, equipe } = resultado;
  if (!cliente) notFound();

  return (
    <>
      <CabecalhoPagina
        titulo={cliente.nome}
        descricao={
          <span className="flex flex-wrap items-center gap-2">
            <span className="tabular-nums">{documento(cliente.cnpj)}</span>
            {cliente.regimeTributario && (
              <Etiqueta>{NOME_REGIME[cliente.regimeTributario]}</Etiqueta>
            )}
            {!cliente.ativo && <Etiqueta>Inativo</Etiqueta>}
            {cliente.codigoZen && <Etiqueta>Zen nº {cliente.codigoZen}</Etiqueta>}
          </span>
        }
      />
      <Cartao>
        <div className="p-5">
          <FormCliente modo="editar" cliente={cliente} equipe={equipe} />
        </div>
      </Cartao>
    </>
  );
}
