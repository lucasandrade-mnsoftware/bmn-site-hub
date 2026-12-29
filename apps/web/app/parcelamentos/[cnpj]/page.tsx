import { NOME_SISTEMA_PARCELAMENTO } from "@zen/shared";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound, unstable_rethrow } from "next/navigation";
import { Suspense } from "react";

import { GuiasParcelamento } from "@/components/guias-parcelamento";
import { SeloRitmo } from "@/components/selo-ritmo";
import { CabecalhoPagina, Cartao, Etiqueta } from "@/components/ui";
import { ApiIndisponivel } from "@/lib/api";
import { parcelamentosDoCliente } from "@/lib/dados";
import { data, dataLocal, documento, mesAtualRecife, mesLongo, reais } from "@/lib/formatar";
import type { ParcelamentoDetalhado } from "@/lib/tipos";

export const metadata: Metadata = { title: "Parcelamentos do cliente" };

export default function PaginaParcelamentosCliente({ params }: PageProps<"/parcelamentos/[cnpj]">) {
  return (
    <>
      <Link
        href="/parcelamentos"
        className="mb-4 inline-block text-sm font-medium text-turquesa hover:underline"
      >
        ← Todos os parcelamentos
      </Link>
      {/* Sem generateStaticParams o CNPJ só existe na requisição: fica dentro do Suspense. */}
      <Suspense fallback={<Carregando />}>
        <Conteudo params={params} />
      </Suspense>
    </>
  );
}

async function Conteudo({ params }: { params: PageProps<"/parcelamentos/[cnpj]">["params"] }) {
  const { cnpj } = await params;
  const resultado = await parcelamentosDoCliente(cnpj).then(
    (dados) => ({ dados }),
    (erro: unknown) => {
      // Deixa passar o redirecionamento para /login (sessão vencida).
      unstable_rethrow(erro);
      return { erro };
    },
  );

  if ("erro" in resultado) {
    const { erro } = resultado;
    return (
      <Cartao>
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
      </Cartao>
    );
  }
  if (!resultado.dados) notFound();

  const { cliente, clienteNome, parcelamentos } = resultado.dados;
  const mesAtual = mesAtualRecife();
  const ativos = parcelamentos.filter((p) => p.ativo);
  const encerrados = parcelamentos.filter((p) => !p.ativo);

  return (
    <>
      <CabecalhoPagina
        titulo={clienteNome ?? documento(cliente)}
        descricao={
          <>
            {clienteNome && <span className="tabular-nums">{documento(cliente)} · </span>}
            {ativos.length} parcelamento{ativos.length === 1 ? "" : "s"} ativo
            {ativos.length === 1 ? "" : "s"}, {encerrados.length} encerrado
            {encerrados.length === 1 ? "" : "s"}
          </>
        }
      />
      <div className="space-y-10">
        {ativos.map((p) => (
          <CartaoParcelamento key={`${p.sistema}-${p.numero}`} p={p} mesAtual={mesAtual} />
        ))}
        {encerrados.length > 0 && (
          <Cartao
            titulo="Encerrados"
            descricao="O detalhe só é consultado enquanto o parcelamento está ativo."
          >
            <ul className="divide-y divide-grade">
              {encerrados.map((p) => (
                <li
                  key={`${p.sistema}-${p.numero}`}
                  className="flex flex-col gap-1 py-3 sm:flex-row sm:items-center sm:justify-between"
                >
                  <p className="flex items-center gap-2 text-sm text-tinta">
                    {NOME_SISTEMA_PARCELAMENTO[p.sistema]}
                    <Etiqueta>{p.sistema}</Etiqueta>
                    <span className="text-suave tabular-nums">nº {p.numero}</span>
                  </p>
                  <p className="text-sm text-suave">
                    {p.situacao} em {data(p.dataSituacao)}
                    <span className="text-apagado"> · pedido em {data(p.dataPedido)}</span>
                  </p>
                </li>
              ))}
            </ul>
          </Cartao>
        )}
      </div>
      <p className="mt-6 text-xs text-apagado">
        Dados do último sync em{" "}
        {dataLocal(
          parcelamentos
            .map((p) => p.sincronizadoEm)
            .sort()
            .at(-1) ?? "",
        )}
        . Para atualizar: pnpm --filter @zen/ingest sync:parcelamentos --cnpj {cliente}
      </p>
    </>
  );
}

/** Bloco solto, no mesmo estilo dos cartões do resumo. */
const ilha = "rounded-2xl bg-(--color-superficie) p-5 ring-1 ring-linha sm:p-6";

function CartaoParcelamento({ p, mesAtual }: { p: ParcelamentoDetalhado; mesAtual: string }) {
  const totalAtualizado = p.debitos.reduce((t, d) => t + d.valorAtualizado, 0);
  const resumo: { rotulo: string; valor: React.ReactNode }[] = [
    {
      rotulo: "Situação",
      valor: <SeloRitmo parcelamento={p} mesAtual={mesAtual} />,
    },
    { rotulo: "Pedido em", valor: data(p.dataPedido) },
    { rotulo: "Parcelas pagas", valor: p.parcelasPagas === null ? "—" : String(p.parcelasPagas) },
    { rotulo: "Total pago", valor: p.valorPago === null ? "—" : reais(p.valorPago) },
    {
      rotulo: "Falta pagar",
      valor:
        p.restantes?.valorPrestacao == null
          ? "—"
          : reais(p.restantes.valorPrestacao * p.restantes.parcelas),
    },
    { rotulo: "Parcelas restantes", valor: p.restantes ? String(p.restantes.parcelas) : "—" },
  ];

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h2 className="flex flex-wrap items-center gap-2 font-semibold text-tinta">
            {NOME_SISTEMA_PARCELAMENTO[p.sistema]}
            <Etiqueta>{p.sistema}</Etiqueta>
            <span className="font-normal text-suave tabular-nums">nº {p.numero}</span>
          </h2>
          <p className="mt-0.5 text-sm text-suave">
            {p.situacao} desde {data(p.dataSituacao)}
          </p>
        </div>
      </div>

      <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-6">
        {resumo.map((r) => (
          <div
            key={r.rotulo}
            className="rounded-xl bg-(--color-superficie) px-4 py-3 ring-1 ring-linha"
          >
            <dt className="text-xs text-suave">{r.rotulo}</dt>
            <dd className="mt-1 text-lg font-bold text-tinta tabular-nums">{r.valor}</dd>
          </div>
        ))}
      </dl>

      <Cartao>
        <GuiasParcelamento cnpj={p.cliente} sistema={p.sistema} mesAtual={mesAtual} />
      </Cartao>

      <div className="grid gap-5 xl:grid-cols-2">
        <section className={ilha}>
          <h3 className="mb-2 text-sm font-semibold text-tinta">
            Pagamentos <span className="font-normal text-suave">({p.pagamentos.length})</span>
          </h3>
          {p.pagamentos.length === 0 ? (
            <p className="text-sm text-suave">Nenhum pagamento registrado.</p>
          ) : (
            <div className="max-h-96 overflow-y-auto rounded-xl border border-linha">
              <table className="w-full text-left text-sm">
                <thead className="sticky top-0 bg-(--color-superficie) text-xs text-suave">
                  <tr className="border-b border-linha">
                    <th scope="col" className="px-4 py-2 font-medium">
                      Parcela
                    </th>
                    <th scope="col" className="px-3 py-2 font-medium">
                      Vencimento
                    </th>
                    <th scope="col" className="px-3 py-2 font-medium">
                      Pago em
                    </th>
                    <th scope="col" className="px-4 py-2 text-right font-medium">
                      Valor
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-grade tabular-nums">
                  {p.pagamentos.map((g) => (
                    <tr key={`${g.mes}-${g.dataArrecadacao}`}>
                      <td className="px-4 py-2 text-tinta">{mesLongo(g.mes)}</td>
                      <td className="px-3 py-2 text-suave">{data(g.vencimento)}</td>
                      <td className="px-3 py-2">
                        <span
                          className={
                            g.dataArrecadacao > g.vencimento ? "text-critico" : "text-suave"
                          }
                        >
                          {data(g.dataArrecadacao)}
                        </span>
                        {g.dataArrecadacao > g.vencimento && (
                          <span className="ml-1.5 text-xs text-critico">após o vencimento</span>
                        )}
                      </td>
                      <td className="px-4 py-2 text-right text-tinta">{reais(g.valor)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <section className={ilha}>
          <h3 className="mb-2 text-sm font-semibold text-tinta">
            Débitos parcelados{" "}
            <span className="font-normal text-suave">
              ({p.debitos.length}
              {p.debitos.length > 0 && <> · {reais(totalAtualizado)} atualizado na consolidação</>})
            </span>
          </h3>
          {p.debitos.length === 0 ? (
            <p className="text-sm text-suave">Sem débitos no detalhe.</p>
          ) : (
            <div className="max-h-96 overflow-y-auto rounded-xl border border-linha">
              <table className="w-full text-left text-sm">
                <thead className="sticky top-0 bg-(--color-superficie) text-xs text-suave">
                  <tr className="border-b border-linha">
                    <th scope="col" className="px-4 py-2 font-medium">
                      Competência
                    </th>
                    <th scope="col" className="px-3 py-2 font-medium">
                      Vencimento
                    </th>
                    <th scope="col" className="px-3 py-2 text-right font-medium">
                      Original
                    </th>
                    <th scope="col" className="px-4 py-2 text-right font-medium">
                      Atualizado
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-grade tabular-nums">
                  {p.debitos.map((d) => (
                    <tr key={`${d.periodoApuracao}-${d.vencimento}-${d.numeroProcesso ?? ""}`}>
                      <td className="px-4 py-2 text-tinta">
                        {mesLongo(d.periodoApuracao)}
                        {d.numeroProcesso && (
                          <p className="text-xs text-apagado">proc. {d.numeroProcesso}</p>
                        )}
                      </td>
                      <td className="px-3 py-2 text-suave">{data(d.vencimento)}</td>
                      <td className="px-3 py-2 text-right text-suave">
                        {reais(d.saldoDevedorOriginal)}
                      </td>
                      <td className="px-4 py-2 text-right text-tinta">
                        {reais(d.valorAtualizado)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}

function Carregando() {
  return (
    <div className="animate-pulse space-y-4" aria-label="Carregando parcelamentos do cliente">
      <div className="h-9 w-80 max-w-full rounded-xl bg-papel" />
      <div className="h-64 rounded-2xl bg-papel" />
    </div>
  );
}
