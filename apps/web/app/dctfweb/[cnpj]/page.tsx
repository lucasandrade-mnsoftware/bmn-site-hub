import type { Metadata } from "next";
import Link from "next/link";
import { notFound, unstable_rethrow } from "next/navigation";
import { Suspense } from "react";

import { AcoesDctfweb } from "@/components/acoes-dctfweb";
import { SeloDctfweb } from "@/components/selo-dctfweb";
import { CabecalhoPagina, Cartao } from "@/components/ui";
import { ApiIndisponivel } from "@/lib/api";
import { obterDctfweb } from "@/lib/dados";
import { dataLocal, documento } from "@/lib/formatar";

export const metadata: Metadata = { title: "DCTFWeb" };

type Props = PageProps<"/dctfweb/[cnpj]">;

const mesBr = (m: string) => m.split("-").reverse().join("/");

export default function PaginaDctfwebCliente({ params }: Props) {
  return (
    <>
      <Link
        href="/dctfweb"
        className="mb-4 inline-block text-sm font-medium text-turquesa hover:underline"
      >
        ← DCTFWeb
      </Link>
      <Suspense fallback={<div className="h-96 animate-pulse rounded-2xl bg-white" />}>
        <Conteudo params={params} />
      </Suspense>
    </>
  );
}

async function Conteudo({ params }: Pick<Props, "params">) {
  const { cnpj } = await params;
  const resultado = await obterDctfweb(cnpj).then(
    (d) => ({ d }),
    (erro: unknown) => {
      unstable_rethrow(erro);
      return { erro };
    },
  );
  if ("erro" in resultado) {
    const { erro } = resultado;
    if (erro instanceof Error && /404/.test(erro.message)) notFound();
    return (
      <Cartao>
        <p className="py-10 text-center text-sm text-critico">
          {erro instanceof ApiIndisponivel
            ? "A API não está rodando. Inicie com: pnpm dev"
            : erro instanceof Error
              ? erro.message
              : String(erro)}
        </p>
      </Cartao>
    );
  }
  const { d } = resultado;
  return (
    <>
      <CabecalhoPagina
        titulo={d.nome}
        descricao={
          <span className="tabular-nums">
            {documento(d.cnpj)} · DCTFWeb
            {d.temFuncionarios !== true && " · sem funcionários no cadastro"}
          </span>
        }
      />
      <Cartao
        className="mb-6"
        titulo="Recibo e guia"
        descricao="Valores e vencimento estão no PDF: a Receita não os devolve em separado."
      >
        <AcoesDctfweb cnpj={d.cnpj} />
      </Cartao>
      {/* Lado a lado em telas largas: recibos consultados à esquerda, guias baixadas à direita. */}
      <div className="grid gap-6 lg:grid-cols-2">
        <Cartao titulo="Recibos consultados" descricao="Situação de cada mês consultado.">
          {d.meses.length === 0 ? (
            <p className="py-6 text-center text-sm text-suave">Nenhum mês consultado ainda.</p>
          ) : (
            <ul className="divide-y divide-grade text-sm">
              {d.meses.map((m) => (
                <li key={m.periodo} className="py-2.5">
                  <div className="flex items-center gap-3">
                    <span className="w-16 font-medium">{mesBr(m.periodo)}</span>
                    <SeloDctfweb mes={m} />
                    <span className="ml-auto text-xs text-apagado">
                      {dataLocal(m.consultadoEm)}
                    </span>
                  </div>
                  {!m.declarada && m.aviso && <p className="mt-1 text-xs text-suave">{m.aviso}</p>}
                </li>
              ))}
            </ul>
          )}
        </Cartao>
        <Cartao titulo="Guias baixadas" descricao="Cada guia emitida pelo painel.">
          {d.guias.length === 0 ? (
            <p className="py-6 text-center text-sm text-suave">Nenhuma guia baixada ainda.</p>
          ) : (
            <ul className="divide-y divide-grade text-sm">
              {d.guias.map((g) => (
                <li key={g.id} className="flex items-center gap-3 py-2.5">
                  <span className="w-16 font-medium">{mesBr(g.periodo)}</span>
                  <span className="ml-auto text-right text-xs text-apagado">
                    {dataLocal(g.geradoEm)}
                    {g.geradoPor ? ` · ${g.geradoPor}` : ""}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Cartao>
      </div>
    </>
  );
}
