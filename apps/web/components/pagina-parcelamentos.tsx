import { type GrupoParcelamento, grupoParcelamento } from "@zen/shared";
import { unstable_rethrow } from "next/navigation";
import { Suspense } from "react";

import { TabelaParcelamentos } from "@/components/tabela-parcelamentos";
import { CabecalhoPagina, Cartao } from "@/components/ui";
import { ApiIndisponivel } from "@/lib/api";
import { listarParcelamentos } from "@/lib/dados";
import { mesAtualRecife } from "@/lib/formatar";

const TITULO: Record<GrupoParcelamento, string> = {
  simples: "Parcelamentos do Simples Nacional",
  mei: "Parcelamentos do MEI",
};

/** Página de parcelamentos de um grupo (Simples Nacional ou MEI), pelas modalidades. */
export function PaginaParcelamentos({ grupo }: { grupo: GrupoParcelamento }) {
  return (
    <>
      <CabecalhoPagina
        titulo={TITULO[grupo]}
        descricao="Parcelamentos na Receita (Integra Contador). Os da PGFN não aparecem aqui."
      />
      <Cartao>
        {/* Dados do banco a cada acesso: ficam dentro do Suspense (cacheComponents). */}
        <Suspense fallback={<Carregando />}>
          <ConteudoParcelamentos grupo={grupo} />
        </Suspense>
      </Cartao>
    </>
  );
}

async function ConteudoParcelamentos({ grupo }: { grupo: GrupoParcelamento }) {
  const resultado = await listarParcelamentos().then(
    (parcelamentos) => ({ parcelamentos }),
    (erro: unknown) => {
      // Deixa passar o redirecionamento para /login (sessão vencida).
      unstable_rethrow(erro);
      return { erro };
    },
  );
  if ("parcelamentos" in resultado) {
    // Calculado no servidor, depois da busca, para o navegador não divergir na virada do mês.
    const mesAtual = mesAtualRecife();
    const doGrupo = resultado.parcelamentos.filter((p) => grupoParcelamento(p.sistema) === grupo);
    return <TabelaParcelamentos parcelamentos={doGrupo} mesAtual={mesAtual} />;
  }

  const { erro } = resultado;
  return (
    <div className="px-6 py-10 text-center text-sm text-suave">
      <p className="font-medium text-critico">Não foi possível carregar os parcelamentos.</p>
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
    <div className="animate-pulse space-y-3" aria-label="Carregando parcelamentos">
      <div className="h-10 rounded-xl bg-papel" />
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="h-16 rounded-xl bg-papel" />
        ))}
      </div>
      {[0, 1, 2, 3, 4].map((i) => (
        <div key={i} className="h-12 rounded-lg bg-papel/70" />
      ))}
    </div>
  );
}
