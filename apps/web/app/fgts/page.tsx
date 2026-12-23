import type { Metadata } from "next";
import { unstable_rethrow } from "next/navigation";
import { Suspense } from "react";

import { ListaFgts } from "@/components/lista-fgts";
import { Bloco } from "@/components/monitor-ui";
import { ApiIndisponivel } from "@/lib/api";
import { listarFgts } from "@/lib/dados";

export const metadata: Metadata = { title: "FGTS" };

export default function PaginaFgts() {
  return (
    <>
      <h1 className="mb-4 text-xl font-bold tracking-tight text-(--color-titulo) sm:text-2xl">
        FGTS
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
  const resultado = await listarFgts().then(
    (clientes) => ({ clientes }),
    (erro: unknown) => {
      // Deixa passar o redirecionamento para /login (sessão vencida).
      unstable_rethrow(erro);
      return { erro };
    },
  );
  if ("erro" in resultado) {
    return (
      <p className="py-10 text-center text-sm text-critico">
        {resultado.erro instanceof ApiIndisponivel
          ? "O servidor do painel não respondeu. Tente de novo em instantes."
          : "Não foi possível carregar a lista. Tente de novo em instantes."}
      </p>
    );
  }
  return <ListaFgts clientes={resultado.clientes} telaUrl={process.env.PGFN_TELA_URL ?? null} />;
}
