import type { Metadata } from "next";
import Link from "next/link";
import { unstable_rethrow } from "next/navigation";
import { Suspense } from "react";

import { ConfigTarefas } from "@/components/config-tarefas";
import { CabecalhoPagina, Cartao } from "@/components/ui";
import { ApiIndisponivel } from "@/lib/api";
import {
  listarAtribuicoes,
  listarClientesCadastrados,
  listarEquipe,
  listarServicos,
} from "@/lib/dados";

export const metadata: Metadata = { title: "Configurar tarefas" };

export default function PaginaConfigurarTarefas() {
  return (
    <>
      <Link
        href="/tarefas"
        className="mb-4 inline-block text-sm font-medium text-turquesa hover:underline"
      >
        ← Tarefas
      </Link>
      <CabecalhoPagina
        titulo="Configurar tarefas"
        descricao="Catálogo de serviços e obrigações, equipe e quem cuida de cada cliente."
      />
      <Cartao>
        <Suspense fallback={<div className="h-64 animate-pulse rounded-xl bg-papel" />}>
          <Conteudo />
        </Suspense>
      </Cartao>
    </>
  );
}

async function Conteudo() {
  const resultado = await Promise.all([
    listarServicos(),
    listarEquipe(),
    listarClientesCadastrados(),
    listarAtribuicoes(),
  ]).then(
    ([servicos, equipe, clientes, atribuicoes]) => ({ servicos, equipe, clientes, atribuicoes }),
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
        <p className="font-medium text-critico">Não foi possível carregar a configuração.</p>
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
  return <ConfigTarefas {...resultado} />;
}
