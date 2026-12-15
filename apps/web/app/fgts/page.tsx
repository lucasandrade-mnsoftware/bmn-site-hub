import type { Metadata } from "next";
import Link from "next/link";
import { unstable_rethrow } from "next/navigation";
import { Suspense } from "react";

import { SeloEmissaoFgts } from "@/components/selos-fgts";
import { CabecalhoPagina, Cartao } from "@/components/ui";
import { ApiIndisponivel } from "@/lib/api";
import { listarFgts } from "@/lib/dados";
import { documento } from "@/lib/formatar";

export const metadata: Metadata = { title: "FGTS" };

const mesBr = (m: string) => m.split("-").reverse().join("/");

export default function PaginaFgts() {
  return (
    <>
      <CabecalhoPagina
        titulo="FGTS"
        descricao="Guias do FGTS Digital (GFD) dos clientes com funcionários. Um robô emite no portal e o PDF fica guardado para baixar."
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
  if (resultado.clientes.length === 0) {
    return (
      <p className="py-10 text-center text-sm text-suave">
        Nenhum cliente com funcionários. Marque “Tem funcionários” no{" "}
        <Link href="/clientes" className="font-medium text-turquesa hover:underline">
          cadastro do cliente
        </Link>
        .
      </p>
    );
  }
  return (
    <div className="-mx-5 overflow-x-auto sm:-mx-6">
      <table className="w-full min-w-[600px] text-sm">
        <thead>
          <tr className="border-b border-linha text-left text-xs text-suave">
            <th className="px-5 py-2 font-medium sm:px-6">Cliente</th>
            <th className="px-5 py-2 font-medium sm:px-6">Última emissão</th>
          </tr>
        </thead>
        <tbody>
          {resultado.clientes.map((c) => (
            <tr key={c.cnpj} className="border-b border-grade last:border-0 hover:bg-papel">
              <td className="px-5 py-3 sm:px-6">
                <Link
                  href={`/fgts/${c.cnpj}`}
                  className="font-medium text-tinta hover:text-turquesa"
                >
                  {c.nome}
                </Link>
                <div className="text-xs text-apagado tabular-nums">
                  {documento(c.cnpj)}
                  {!c.ativo && " · inativo"}
                  {c.temFuncionarios !== true && " · sem funcionários no cadastro"}
                </div>
              </td>
              <td className="px-5 py-3 sm:px-6">
                {c.ultimaEmissao ? (
                  <span className="inline-flex items-center gap-2">
                    {mesBr(c.ultimaEmissao.competencia)}
                    <SeloEmissaoFgts status={c.ultimaEmissao.status} />
                  </span>
                ) : (
                  <span className="text-suave">Nenhuma ainda</span>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
