import type { Metadata } from "next";
import Link from "next/link";
import { notFound, unstable_rethrow } from "next/navigation";
import { Suspense } from "react";

import { AcoesDctfweb } from "@/components/acoes-dctfweb";
import { SeloDctfweb } from "@/components/selo-dctfweb";
import { SeloEnviada } from "@/components/selo-enviada";
import { TransmissaoDctfweb } from "@/components/transmissao-dctfweb";
import { CabecalhoPagina, Cartao } from "@/components/ui";
import { ApiIndisponivel } from "@/lib/api";
import { listarCertificados, obterDctfweb } from "@/lib/dados";
import { data, dataLocal, documento, reais } from "@/lib/formatar";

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
  const certificados = await listarCertificados().catch((e: unknown) => {
    unstable_rethrow(e);
    return null;
  });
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
        <AcoesDctfweb
          cnpj={d.cnpj}
          debitosPorMes={Object.fromEntries(d.meses.map((m) => [m.periodo, m.debitos]))}
          declarados={d.meses.filter((m) => m.declarada).map((m) => m.periodo)}
          situacoes={Object.fromEntries(
            d.meses.map((m) => [m.periodo, { situacao: m.situacao, aviso: m.aviso }]),
          )}
        />
      </Cartao>
      <div id="transmissao" className="scroll-mt-24">
        <Cartao
          className="mb-6"
          titulo="Transmissão"
          descricao="Envia à Receita a declaração em andamento. O que é necessário e o que este cliente já tem:"
        >
          <TransmissaoDctfweb cnpj={d.cnpj} meses={d.meses} certificados={certificados} />
        </Cartao>
      </div>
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
                    {m.pago ? (
                      <span className="rounded-full bg-ok-suave px-2 py-0.5 text-xs font-medium text-ok tabular-nums">
                        Paga {reais(m.pago.valor)}
                        {m.pago.data && ` em ${data(m.pago.data)}`}
                      </span>
                    ) : (
                      m.declarada && (
                        <span className="rounded-full bg-papel px-2 py-0.5 text-xs text-suave">
                          Sem pagamento
                        </span>
                      )
                    )}
                    <span className="ml-auto text-xs text-apagado">
                      {dataLocal(m.consultadoEm)}
                    </span>
                  </div>
                  {!m.declarada && m.aviso && <p className="mt-1 text-xs text-suave">{m.aviso}</p>}
                  {m.declarada && m.saldoPagar !== null && (
                    <div className="mt-1.5 space-y-1 pl-[4.75rem]">
                      <p className="text-xs text-suave">
                        <span className="font-medium text-tinta tabular-nums">
                          {reais(m.saldoPagar)}
                        </span>{" "}
                        a pagar de {reais(m.debitosApurados ?? 0)} apurados
                        {m.retificadora ? " · retificadora" : ""}
                        {m.transmitidaEm ? ` · transmitida ${dataLocal(m.transmitidaEm)}` : ""}
                      </p>
                      {m.tributos.some((t) => t.saldo > 0) && (
                        <ul className="flex flex-wrap gap-x-3 gap-y-0.5 text-xs text-apagado">
                          {m.tributos
                            .filter((t) => t.saldo > 0)
                            .map((t) => (
                              <li key={t.tributo} className="tabular-nums">
                                {t.tributo}: {reais(t.saldo)}
                              </li>
                            ))}
                        </ul>
                      )}
                    </div>
                  )}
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
                <li key={g.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2.5">
                  <span className="w-16 font-medium">{mesBr(g.periodo)}</span>
                  {g.total !== null ? (
                    <span className="flex flex-col">
                      <span className="font-medium tabular-nums">{reais(g.total)}</span>
                      <span className="text-xs text-suave">
                        {g.vencimento ? `vence ${data(g.vencimento)}` : ""}
                        {g.pagarAte && g.pagarAte !== g.vencimento
                          ? ` · pagar até ${data(g.pagarAte)}`
                          : ""}
                        {g.multa || g.juros
                          ? ` · com multa e juros de ${reais((g.multa ?? 0) + (g.juros ?? 0))}`
                          : ""}
                      </span>
                    </span>
                  ) : (
                    <span className="text-xs text-apagado">valor não lido do PDF</span>
                  )}
                  <span className="ml-auto text-right text-xs text-apagado">
                    {dataLocal(g.geradoEm)}
                    {g.geradoPor ? ` · ${g.geradoPor}` : ""}
                    <SeloEnviada g={g} />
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
