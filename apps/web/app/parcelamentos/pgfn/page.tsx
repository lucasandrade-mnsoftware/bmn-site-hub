import type { Metadata } from "next";
import { unstable_rethrow } from "next/navigation";
import { Suspense } from "react";

import { ParcelamentosPgfn } from "@/components/parcelamentos-pgfn";
import { CabecalhoPagina, Cartao } from "@/components/ui";
import { listarClientesCadastrados, listarParcelamentosPgfn } from "@/lib/dados";

export const metadata: Metadata = { title: "Parcelamentos da PGFN" };

export default function Pagina() {
  return (
    <>
      <CabecalhoPagina
        titulo="Parcelamentos da PGFN"
        descricao="A PGFN não tem API. Cadastre o parcelamento e clique em “Gerar guia”: o SISPAR abre já preenchido numa janela do computador que roda o worker com PGFN_ROBO_LOCAL=1; você resolve o captcha e o PDF é salvo sozinho."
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
    />
  );
}
