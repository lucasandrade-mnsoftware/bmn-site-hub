import type { Metadata } from "next";
import Link from "next/link";
import { unstable_rethrow } from "next/navigation";
import { Suspense } from "react";

import { AgendaTarefas } from "@/components/agenda-tarefas";
import { CabecalhoPagina, Cartao } from "@/components/ui";
import { ApiIndisponivel } from "@/lib/api";
import { listarEquipe, painelTarefas } from "@/lib/dados";
import { hojeRecife } from "@/lib/formatar";

export const metadata: Metadata = { title: "Tarefas" };

/** "2026-11" válido → ele; qualquer outra coisa → undefined (a API escolhe). */
function competenciaDe(valor: string | string[] | undefined): string | undefined {
  const v = Array.isArray(valor) ? valor[0] : valor;
  return v && /^\d{4}-(0[1-9]|1[0-2])$/.test(v) ? v : undefined;
}

export default function PaginaTarefas({ searchParams }: PageProps<"/tarefas">) {
  return (
    <>
      <CabecalhoPagina
        titulo="Tarefas"
        descricao="Serviços e obrigações de cada cliente no mês, com responsável, prazo e checklist."
        acoes={
          <Link
            href="/tarefas/configurar"
            className="rounded-full border border-turquesa px-4 py-2 text-sm font-medium text-turquesa transition-colors hover:bg-turquesa hover:text-white"
          >
            Configurar serviços e equipe
          </Link>
        }
      />
      <Cartao>
        {/* Competência vem da URL e os dados do banco: só existem na requisição. */}
        <Suspense fallback={<Carregando />}>
          <Conteudo searchParams={searchParams} />
        </Suspense>
      </Cartao>
    </>
  );
}

async function Conteudo({ searchParams }: { searchParams: PageProps<"/tarefas">["searchParams"] }) {
  const competencia = competenciaDe((await searchParams).competencia);
  const resultado = await Promise.all([painelTarefas(competencia), listarEquipe()]).then(
    ([painel, equipe]) => ({ painel, equipe }),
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
        <p className="font-medium text-critico">Não foi possível carregar as tarefas.</p>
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
  // Calculado no servidor, depois da busca, para o navegador não divergir na virada do dia.
  const hoje = hojeRecife();
  return <AgendaTarefas painel={resultado.painel} equipe={resultado.equipe} hoje={hoje} />;
}

function Carregando() {
  return (
    <div className="animate-pulse space-y-3" aria-label="Carregando tarefas">
      <div className="h-10 rounded-xl bg-papel" />
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="h-28 rounded-2xl bg-papel" />
        ))}
      </div>
      {[0, 1, 2, 3, 4].map((i) => (
        <div key={i} className="h-14 rounded-lg bg-papel/70" />
      ))}
    </div>
  );
}
