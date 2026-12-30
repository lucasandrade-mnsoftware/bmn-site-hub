import type { Metadata } from "next";
import Link from "next/link";
import { notFound, unstable_rethrow } from "next/navigation";
import { Suspense } from "react";

import { GerarDasMei } from "@/components/gerar-das-mei";
import { MesesMei } from "@/components/meses-mei";
import { SeloEnviada } from "@/components/selo-enviada";
import { CabecalhoPagina, Cartao } from "@/components/ui";
import { ApiIndisponivel } from "@/lib/api";
import { obterMei } from "@/lib/dados";
import { dataLocal, documento, hojeRecife, reais } from "@/lib/formatar";

export const metadata: Metadata = { title: "Guias do MEI" };

type Props = PageProps<"/mei/[cnpj]">;

const dataBr = (d: string | null) => (d ? d.split("-").reverse().join("/") : "—");
const mesBr = (m: string) => m.split("-").reverse().join("/");

export default function PaginaMeiCliente({ params }: Props) {
  return (
    <>
      <Link
        href="/mei"
        className="mb-4 inline-block text-sm font-medium text-turquesa hover:underline"
      >
        ← Guias do MEI
      </Link>
      <Suspense
        fallback={<div className="h-96 animate-pulse rounded-2xl bg-(--color-superficie)" />}
      >
        <Conteudo params={params} />
      </Suspense>
    </>
  );
}

async function Conteudo({ params }: Pick<Props, "params">) {
  const { cnpj } = await params;
  const resultado = await obterMei(cnpj).then(
    (mei) => ({ mei }),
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
  const { mei } = resultado;
  return (
    <>
      <CabecalhoPagina
        titulo={mei.nome}
        descricao={<span className="tabular-nums">{documento(mei.cnpj)} · MEI</span>}
      />
      <Cartao
        className="mb-6"
        titulo="Gerar guia"
        descricao="O PDF baixa na hora. A Receita não informa por esta API se a guia foi paga."
      >
        <GerarDasMei cnpj={mei.cnpj} jaGerados={mei.guias.map((g) => g.periodo)} />
      </Cartao>
      <Cartao
        className="mb-6"
        titulo="Últimos 12 meses"
        descricao="Pela tentativa de gerar cada DAS: sem guia = pago; meses fora do SIMEI não aparecem."
      >
        <MesesMei cnpj={mei.cnpj} meses={mei.meses} hoje={hojeRecife()} />
      </Cartao>
      <Cartao
        className="mb-6"
        titulo="Dívida ativa"
        descricao={
          mei.dividasConsultadasEm
            ? `Débitos enviados para dívida ativa, consultados em ${dataLocal(mei.dividasConsultadasEm)}.`
            : "Nenhum débito em dívida ativa registrado (consultado na sincronização do cadastro, últimos 5 anos)."
        }
      >
        {mei.dividas.length > 0 && (
          <div className="-mx-5 overflow-x-auto sm:-mx-6">
            <table className="w-full min-w-[560px] text-sm">
              <thead>
                <tr className="border-b border-linha text-left text-xs text-suave">
                  <th className="px-5 py-2 font-medium sm:px-6">Mês</th>
                  <th className="px-3 py-2 font-medium">Tributo</th>
                  <th className="px-3 py-2 font-medium">Situação</th>
                  <th className="px-5 py-2 text-right font-medium sm:px-6">Valor</th>
                </tr>
              </thead>
              <tbody>
                {mei.dividas.map((d) => (
                  <tr
                    key={`${d.periodo}-${d.tributo}`}
                    className="border-b border-grade last:border-0"
                  >
                    <td className="px-5 py-2.5 sm:px-6">{mesBr(d.periodo)}</td>
                    <td className="px-3 py-2.5">
                      {d.tributo} <span className="text-xs text-apagado">({d.ente})</span>
                    </td>
                    <td className="px-3 py-2.5 text-critico">{d.situacao}</td>
                    <td className="px-5 py-2.5 text-right tabular-nums sm:px-6">
                      {reais(d.valor)}
                    </td>
                  </tr>
                ))}
                <tr>
                  <td colSpan={3} className="px-5 py-2.5 text-right text-xs text-suave sm:px-6">
                    Total
                  </td>
                  <td className="px-5 py-2.5 text-right font-medium tabular-nums sm:px-6">
                    {reais(mei.dividas.reduce((s, d) => s + d.valor, 0))}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        )}
      </Cartao>
      <Cartao titulo="Guias geradas">
        {mei.guias.length === 0 ? (
          <p className="py-6 text-center text-sm text-suave">Nenhuma guia gerada ainda.</p>
        ) : (
          <div className="-mx-5 overflow-x-auto sm:-mx-6">
            <table className="w-full min-w-[720px] text-sm">
              <thead>
                <tr className="border-b border-linha text-left text-xs text-suave">
                  <th className="px-5 py-2 font-medium sm:px-6">Mês</th>
                  <th className="px-3 py-2 font-medium">Vencimento</th>
                  <th className="px-3 py-2 font-medium">Composição</th>
                  <th className="px-3 py-2 text-right font-medium">Total</th>
                  <th className="px-5 py-2 font-medium sm:px-6">Gerada</th>
                </tr>
              </thead>
              <tbody>
                {mei.guias.map((g) => (
                  <tr key={g.id} className="border-b border-grade align-top last:border-0">
                    <td className="px-5 py-3 font-medium sm:px-6">{mesBr(g.periodo)}</td>
                    <td className="px-3 py-3">
                      {dataBr(g.vencimento)}
                      {g.pagarAte && (
                        <div className="text-xs text-apagado">pagar até {dataBr(g.pagarAte)}</div>
                      )}
                    </td>
                    <td className="px-3 py-3 text-xs text-suave">
                      {g.composicao.map((c) => (
                        <div key={c.codigo}>
                          {c.denominacao.split(" - ")[0]}: {reais(c.total)}
                        </div>
                      ))}
                    </td>
                    <td className="px-3 py-3 text-right tabular-nums">
                      {g.total === null ? "—" : reais(g.total)}
                      {(g.multa ?? 0) + (g.juros ?? 0) > 0 && (
                        <div className="text-xs text-alerta-texto">
                          com {reais((g.multa ?? 0) + (g.juros ?? 0))} de multa e juros
                        </div>
                      )}
                    </td>
                    <td className="px-5 py-3 text-xs text-suave sm:px-6">
                      {dataLocal(g.geradoEm)}
                      {g.geradoPor ? ` · ${g.geradoPor}` : ""}
                      <SeloEnviada g={g} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Cartao>
    </>
  );
}
