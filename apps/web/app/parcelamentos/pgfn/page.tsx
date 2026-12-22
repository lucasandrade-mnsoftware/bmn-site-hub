import type { Metadata } from "next";
import { unstable_rethrow } from "next/navigation";
import { Suspense } from "react";
import { Bloco } from "@/components/monitor-ui";
import { ParcelamentosPgfn } from "@/components/parcelamentos-pgfn";
import { listarClientesCadastrados, listarParcelamentosPgfn } from "@/lib/dados";

export const metadata: Metadata = { title: "Parcelamentos da PGFN" };

export default function Pagina() {
  return (
    <>
      <h1 className="mb-4 text-xl font-bold tracking-tight text-(--color-titulo) sm:text-2xl">
        Parcelamentos da PGFN
      </h1>
      <Bloco>
        <Suspense fallback={<div className="h-64 animate-pulse rounded-xl bg-papel" />}>
          <Conteudo />
        </Suspense>
      </Bloco>
    </>
  );
}

async function Conteudo() {
  const dados = await Promise.all([listarParcelamentosPgfn(), listarClientesCadastrados()]).then(
    ([parcelamentos, clientes]) => ({ parcelamentos, clientes }),
    (e: unknown) => {
      unstable_rethrow(e);
      return null;
    },
  );
  if (!dados) {
    return (
      <p className="py-10 text-center text-sm text-critico">
        Não foi possível carregar os parcelamentos. Tente de novo em instantes.
      </p>
    );
  }
  return (
    <ParcelamentosPgfn
      parcelamentos={dados.parcelamentos}
      clientes={dados.clientes.map((c) => ({ cnpj: c.cnpj, nome: c.nome }))}
      telaUrl={process.env.PGFN_TELA_URL ?? null}
    />
  );
}
