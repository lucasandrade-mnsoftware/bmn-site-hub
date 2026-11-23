import type { Metadata } from "next";
import { Suspense } from "react";

import { TabelaNfse } from "@/components/tabela-nfse";
import { CabecalhoPagina, Cartao } from "@/components/ui";
import { ApiIndisponivel } from "@/lib/api";
import { listarNfse } from "@/lib/dados";

export const metadata: Metadata = { title: "NFS-e" };

export default function PaginaNfse() {
  return (
    <>
      <CabecalhoPagina
        titulo="NFS-e"
        descricao="Notas fiscais de serviço, prestadas e tomadas pelo cliente (Sistema Nacional/ADN)."
      />
      <Cartao>
        {/* Dados do banco a cada acesso: ficam dentro do Suspense (cacheComponents). */}
        <Suspense fallback={<Carregando />}>
          <ConteudoNfse />
        </Suspense>
      </Cartao>
    </>
  );
}

async function ConteudoNfse() {
  const resultado = await listarNfse().then(
    (notas) => ({ notas }),
    (erro: unknown) => ({ erro }),
  );
  if ("notas" in resultado) return <TabelaNfse notas={resultado.notas} />;

  const { erro } = resultado;
  return (
    <div className="px-6 py-10 text-center text-sm text-suave">
      <p className="font-medium text-critico">Não foi possível carregar as NFS-e.</p>
      <p className="mt-1">
        {erro instanceof ApiIndisponivel
          ? "A API não está rodando. Inicie com: pnpm --filter @zen/api dev"
          : erro instanceof Error
            ? erro.message
            : String(erro)}
      </p>
    </div>
  );
}

function Carregando() {
  return (
    <div className="animate-pulse space-y-3" aria-label="Carregando NFS-e">
      <div className="h-10 rounded-xl bg-papel" />
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="h-16 rounded-xl bg-papel" />
        ))}
      </div>
      {[0, 1, 2, 3, 4, 5].map((i) => (
        <div key={i} className="h-12 rounded-lg bg-papel/70" />
      ))}
    </div>
  );
}
