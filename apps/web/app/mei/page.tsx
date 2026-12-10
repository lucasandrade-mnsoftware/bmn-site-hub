import type { Metadata } from "next";
import Link from "next/link";
import { unstable_rethrow } from "next/navigation";
import { Suspense } from "react";

import { CabecalhoPagina, Cartao } from "@/components/ui";
import { ApiIndisponivel } from "@/lib/api";
import { listarMei } from "@/lib/dados";
import { documento, reais } from "@/lib/formatar";

export const metadata: Metadata = { title: "Guias do MEI" };

const dataBr = (d: string) => d.split("-").reverse().join("/");
const mesBr = (m: string) => m.split("-").reverse().join("/");

export default function PaginaMei() {
  return (
    <>
      <CabecalhoPagina
        titulo="Guias do MEI"
        descricao="DAS-MEI dos clientes com regime MEI no cadastro, gerado na hora pelo Integra Contador."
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
  const resultado = await listarMei().then(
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
      <p className="py-10 text-center text-sm text-critico">
        {erro instanceof ApiIndisponivel
          ? "A API não está rodando. Inicie com: pnpm dev"
          : erro instanceof Error
            ? erro.message
            : String(erro)}
      </p>
    );
  }
  if (resultado.clientes.length === 0) {
    return (
      <p className="py-10 text-center text-sm text-suave">
        Nenhum cliente com regime MEI. Defina o regime no{" "}
        <Link href="/clientes" className="font-medium text-turquesa hover:underline">
          cadastro do cliente
        </Link>
        .
      </p>
    );
  }
  return (
    <div className="-mx-5 overflow-x-auto sm:-mx-6">
      <table className="w-full min-w-[640px] text-sm">
        <thead>
          <tr className="border-b border-linha text-left text-xs text-suave">
            <th className="px-5 py-2 font-medium sm:px-6">Cliente</th>
            <th className="px-3 py-2 font-medium">Última guia gerada</th>
            <th className="px-5 py-2 text-right font-medium sm:px-6">Valor</th>
          </tr>
        </thead>
        <tbody>
          {resultado.clientes.map((c) => (
            <tr key={c.cnpj} className="border-b border-grade last:border-0 hover:bg-papel">
              <td className="px-5 py-3 sm:px-6">
                <Link
                  href={`/mei/${c.cnpj}`}
                  className="font-medium text-tinta hover:text-turquesa"
                >
                  {c.nome}
                </Link>
                <div className="text-xs text-apagado tabular-nums">
                  {documento(c.cnpj)}
                  {!c.ativo && " · inativo"}
                </div>
              </td>
              <td className="px-3 py-3 text-suave">
                {c.ultimoDas
                  ? `${mesBr(c.ultimoDas.periodo)}` +
                    (c.ultimoDas.vencimento ? ` · vence ${dataBr(c.ultimoDas.vencimento)}` : "")
                  : "Nenhuma ainda"}
              </td>
              <td className="px-5 py-3 text-right tabular-nums sm:px-6">
                {c.ultimoDas?.total == null ? "—" : reais(c.ultimoDas.total)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
