import type { Metadata } from "next";
import Link from "next/link";
import { unstable_rethrow } from "next/navigation";
import { Suspense } from "react";

import { QuadroSimplesAno } from "@/components/quadro-simples";
import { CabecalhoPagina, Cartao } from "@/components/ui";
import { ApiIndisponivel } from "@/lib/api";
import { quadroSimples } from "@/lib/dados";
import { hojeRecife } from "@/lib/formatar";

export const metadata: Metadata = { title: "Simples Nacional" };

/** "2026" → 2026; qualquer outra coisa → undefined (a API escolhe o ano mais recente). */
function anoDe(valor: string | string[] | undefined): number | undefined {
  const n = Number(Array.isArray(valor) ? valor[0] : valor);
  return Number.isInteger(n) && n >= 2018 && n <= 2100 ? n : undefined;
}

export default function PaginaSimples({ searchParams }: PageProps<"/simples">) {
  return (
    <>
      <CabecalhoPagina
        titulo="Simples Nacional"
        descricao="Declarações do PGDAS-D e DAS por mês, consultados na Receita (Integra Contador)."
      />
      <Cartao>
        {/* O ano vem da URL e os dados do banco: só existem na requisição. */}
        <Suspense fallback={<Carregando />}>
          <Conteudo searchParams={searchParams} />
        </Suspense>
      </Cartao>
    </>
  );
}

async function Conteudo({ searchParams }: { searchParams: PageProps<"/simples">["searchParams"] }) {
  const ano = anoDe((await searchParams).ano);
  const resultado = await quadroSimples(ano).then(
    (quadro) => ({ quadro }),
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
        <p className="font-medium text-critico">Não foi possível carregar o Simples Nacional.</p>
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

  const { quadro } = resultado;
  // Calculado no servidor, depois da busca, para o navegador não divergir na virada do dia.
  const hoje = hojeRecife();
  return (
    <>
      {quadro.anos.length > 1 && (
        <nav aria-label="Ano" className="mb-5 flex flex-wrap gap-2">
          {quadro.anos.map((a) => (
            <Link
              key={a}
              href={`/simples?ano=${a}`}
              aria-current={a === quadro.ano ? "page" : undefined}
              className={`rounded-full px-3.5 py-1.5 text-sm font-medium transition-colors ${
                a === quadro.ano
                  ? "bg-marinho text-white"
                  : "border border-linha text-suave hover:border-turquesa hover:text-turquesa"
              }`}
            >
              {a}
            </Link>
          ))}
        </nav>
      )}
      <QuadroSimplesAno quadro={quadro} hoje={hoje} />
    </>
  );
}

function Carregando() {
  return (
    <div className="animate-pulse space-y-3" aria-label="Carregando Simples Nacional">
      <div className="grid gap-4 sm:grid-cols-3">
        {[0, 1, 2].map((i) => (
          <div key={i} className="h-28 rounded-2xl bg-papel" />
        ))}
      </div>
      {[0, 1, 2, 3, 4].map((i) => (
        <div key={i} className="h-12 rounded-lg bg-papel/70" />
      ))}
    </div>
  );
}
