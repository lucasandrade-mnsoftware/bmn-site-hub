import {
  type EmissaoPgfn,
  formatarReais,
  NOME_NATUREZA_PGFN,
  type PrestacaoSispar,
  type SituacaoPrestacaoPgfn,
  situacaoPrestacaoPgfn,
} from "@zen/shared";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound, unstable_rethrow } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";

import { AcoesParcelamentoPgfn } from "@/components/acoes-parcelamento-pgfn";
import { ExportarCsv } from "@/components/exportar-csv";
import { Bloco } from "@/components/monitor-ui";
import { Selo } from "@/components/parcelamentos-pgfn";
import { ApiIndisponivel } from "@/lib/api";
import { obterParcelamentoPgfn } from "@/lib/dados";
import { dataLocal, documento } from "@/lib/formatar";
import type { DetalheParcelamentoPgfn } from "@/lib/tipos";

export const metadata: Metadata = { title: "Parcelamento da PGFN" };

// O mesBr do componente é de cliente: o servidor não pode chamá-lo.
const mesBr = (m: string) => m.split("-").reverse().join("/");
const hojeRecife = () =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "America/Recife" }).format(new Date());

export default function Pagina({ params }: PageProps<"/parcelamentos/pgfn/[id]">) {
  return (
    <>
      <Link
        href="/parcelamentos/pgfn"
        className="mb-3 inline-block text-sm text-turquesa hover:underline"
      >
        ← Parcelamentos da PGFN
      </Link>
      <Suspense
        fallback={<div className="h-96 animate-pulse rounded-2xl bg-(--color-superficie)" />}
      >
        <Conteudo params={params} />
      </Suspense>
    </>
  );
}

async function Conteudo({ params }: { params: Promise<{ id: string }> }) {
  await connection();
  const { id } = await params;
  if (!/^\d{1,9}$/.test(id)) notFound();
  let d: DetalheParcelamentoPgfn;
  try {
    d = await obterParcelamentoPgfn(id);
  } catch (e) {
    unstable_rethrow(e);
    if (!(e instanceof ApiIndisponivel) && /404/.test(String(e))) notFound();
    return (
      <Bloco>
        <p className="py-8 text-center text-sm text-critico">
          Não foi possível carregar o parcelamento. Tente de novo em instantes.
        </p>
      </Bloco>
    );
  }

  const p = d.parcelamento;
  const atual = d.emissoes.find((e) => e.situacao) ?? null;
  const pendencias = atual?.pendencias ?? [];
  const pagas = d.prestacoes?.linhas.filter((x) => x.saldo === 0) ?? null;
  const emAndamento = d.emissoes.some((e) => e.status === "na_fila" || e.status === "rodando");

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-bold tracking-tight text-(--color-titulo) sm:text-2xl">
          {p.clienteNome}
          {!p.ativo && (
            <span className="ml-2 rounded-md bg-papel px-2 py-0.5 align-middle text-xs font-semibold text-suave">
              Desativado
            </span>
          )}
        </h1>
        <p className="mt-1 text-sm text-suave tabular-nums">
          {documento(p.cliente)} · parcelamento {p.numero} · {NOME_NATUREZA_PGFN[p.natureza]}
          {p.observacao && ` · ${p.observacao}`}
        </p>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-6">
        <Numero rotulo="Situação">
          {atual ? <Selo e={atual} /> : <span className="text-suave">Sem consulta</span>}
          {atual && (
            <span className="mt-1 block text-xs text-apagado">
              lida em {mesBr(atual.competencia)}
            </span>
          )}
        </Numero>
        <Numero rotulo="Pedido em">{d.dataAdesao ?? "—"}</Numero>
        <Numero rotulo="Parcelas pagas">{pagas ? pagas.length : "—"}</Numero>
        <Numero rotulo="Total pago">
          {pagas ? formatarReais(pagas.reduce((t, x) => t + (x.valor ?? 0), 0)) : "—"}
        </Numero>
        <Numero rotulo="Falta pagar">
          {p.restantes?.valorPrestacao != null
            ? formatarReais(p.restantes.valorPrestacao * p.restantes.parcelas)
            : "—"}
        </Numero>
        <Numero rotulo="Parcelas restantes">{p.restantes ? p.restantes.parcelas : "—"}</Numero>
      </div>

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <Bloco titulo="Gerar guia">
          <AcoesParcelamentoPgfn
            id={p.id}
            descricao={`o parcelamento ${p.numero} de ${p.clienteNome}`}
            ativo={p.ativo}
            emAndamento={emAndamento}
            telaUrl={process.env.PGFN_TELA_URL ?? null}
            rodando={d.emissoes.some((e) => e.status === "rodando")}
            emissaoAberta={
              d.emissoes.find((e) => e.status === "na_fila" || e.status === "rodando")?.id ?? null
            }
          />
          <p className="mt-3 text-xs text-apagado">
            A janela do SISPAR abre na tela; você marca o captcha e o robô emite e salva; só manda
            ao cliente com “Mandar pro cliente” marcado.
          </p>
        </Bloco>
        <Bloco titulo="Parcelas em atraso" descricao="Da última consulta ao SISPAR.">
          {pendencias.length === 0 ? (
            <p className="text-sm text-suave">
              {atual ? "Nenhuma parcela em atraso." : "Ainda não consultado."}
            </p>
          ) : (
            <table className="w-full text-left text-[0.8125rem]">
              <thead className="border-b border-linha text-xs text-suave">
                <tr>
                  <th className="py-2 font-medium">Parcela</th>
                  <th className="py-2 font-medium">Vencimento</th>
                  <th className="py-2 text-right font-medium">Saldo</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-linha tabular-nums">
                {pendencias.map((x) => (
                  <tr key={x.prestacao}>
                    <td className="py-2 text-tinta">{x.prestacao}</td>
                    <td className="py-2 text-suave">{x.vencimento}</td>
                    <td className="py-2 text-right font-medium text-critico">
                      {formatarReais(x.valor)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Bloco>
      </div>

      {d.prestacoes ? (
        <Bloco
          titulo="Prestações"
          descricao={`Cópia da tabela do SISPAR, lida em ${dataLocal(d.prestacoes.lidaEm)}.`}
          acao={
            <ExportarCsv
              arquivo={`prestacoes-pgfn-${p.numero}`}
              cabecalho={[
                "Prestação",
                "Vencimento",
                "Valor",
                "Saldo devedor",
                "Pagamento",
                "Situação",
              ]}
              linhas={d.prestacoes.linhas.map((l) => [
                l.prestacao,
                l.vencimento,
                l.valor,
                l.saldo === 0 ? 0 : (p.restantes?.valorPrestacao ?? null),
                l.pagamento,
                SITUACAO_PRESTACAO[situacaoPrestacaoPgfn(l, hojeRecife())].texto,
              ])}
            />
          }
        >
          <TabelaPrestacoes
            linhas={d.prestacoes.linhas}
            emissoes={d.emissoes}
            valorPrestacao={p.restantes?.valorPrestacao ?? null}
          />
        </Bloco>
      ) : (
        <Bloco titulo="Histórico de guias" descricao="Todas as guias pedidas, da mais recente.">
          {d.emissoes.length === 0 ? (
            <p className="text-sm text-suave">Nenhuma guia pedida ainda.</p>
          ) : (
            <div className="-mx-5 overflow-x-auto sm:-mx-6">
              <table className="w-full min-w-[44rem] text-left text-[0.8125rem]">
                <thead className="border-b border-linha text-xs text-suave">
                  <tr>
                    <th className="px-5 py-2.5 font-medium sm:px-6">Mês</th>
                    <th className="px-3 py-2.5 font-medium">Situação</th>
                    <th className="px-3 py-2.5 font-medium">Pedida em</th>
                    <th className="px-3 py-2.5 font-medium">Envio</th>
                    <th className="px-5 py-2.5 text-right font-medium sm:px-6">PDF</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-linha">
                  {d.emissoes.map((e) => (
                    <tr key={e.id} className="align-top hover:bg-papel">
                      <td className="px-5 py-2.5 font-medium text-tinta tabular-nums sm:px-6">
                        {mesBr(e.competencia)}
                      </td>
                      <td className="px-3 py-2.5">
                        <Selo e={e} />
                        {e.erro && <p className="mt-1 max-w-80 text-xs text-critico">{e.erro}</p>}
                      </td>
                      <td className="px-3 py-2.5 text-suave tabular-nums">
                        {dataLocal(e.pedidoEm)}
                      </td>
                      <td className="px-3 py-2.5 text-suave">
                        {e.enviadaCliente ? (
                          <>
                            <span className="text-ok">Enviada</span>
                            {e.enviadaModo === "teste" && " (teste)"}
                            {e.enviadaModo === "manual" && " (marcada à mão)"}
                            {e.enviadaEm && (
                              <span className="block text-xs tabular-nums">
                                {dataLocal(e.enviadaEm)}
                              </span>
                            )}
                          </>
                        ) : e.status === "ok" && e.arquivo ? (
                          "Não enviada"
                        ) : (
                          "—"
                        )}
                      </td>
                      <td className="px-5 py-2.5 text-right sm:px-6">
                        {e.status === "ok" && e.arquivo ? (
                          <a
                            href={`/parcelamentos/pgfn/emissoes/${e.id}/pdf`}
                            className="text-sm font-medium text-turquesa hover:underline"
                          >
                            Baixar
                          </a>
                        ) : (
                          <span className="text-apagado">—</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Bloco>
      )}
    </div>
  );
}

const SITUACAO_PRESTACAO: Record<SituacaoPrestacaoPgfn, { texto: string; classe: string }> = {
  paga: { texto: "Paga", classe: "bg-ok-suave text-ok" },
  em_atraso: { texto: "Em atraso", classe: "bg-critico-suave text-critico" },
  a_pagar: { texto: "A pagar", classe: "bg-papel text-suave" },
};

function TabelaPrestacoes({
  linhas,
  emissoes,
  valorPrestacao,
}: {
  linhas: PrestacaoSispar[];
  emissoes: EmissaoPgfn[];
  /** "Valor da Prestação" com juros (o mesmo do Falta pagar): o saldo de cada parcela em aberto. */
  valorPrestacao: number | null;
}) {
  const hoje = hojeRecife();
  // Guia gerada de cada mês: a mais recente com PDF (emissões vêm da mais nova).
  const guiaDoMes = (venc: string) => {
    const [, mm, aaaa] = venc.split("/");
    return emissoes.find(
      (e) => e.competencia === `${aaaa}-${mm}` && e.status === "ok" && e.arquivo,
    );
  };
  return (
    <div className="-mx-5 overflow-x-auto sm:-mx-6">
      <table className="w-full min-w-[44rem] text-left text-[0.8125rem]">
        <thead className="border-b border-linha text-xs text-suave">
          <tr>
            <th className="px-5 py-2.5 font-medium sm:px-6">Prestação</th>
            <th className="px-3 py-2.5 font-medium">Vencimento</th>
            <th className="px-3 py-2.5 text-right font-medium">Valor</th>
            <th className="px-3 py-2.5 text-right font-medium">Saldo devedor</th>
            <th className="px-3 py-2.5 font-medium">Pagamento</th>
            <th className="px-3 py-2.5 font-medium">Situação</th>
            <th className="px-5 py-2.5 text-right font-medium sm:px-6">Guia</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-linha">
          {linhas.map((l) => {
            const s = SITUACAO_PRESTACAO[situacaoPrestacaoPgfn(l, hoje)];
            const g = guiaDoMes(l.vencimento);
            return (
              <tr key={l.prestacao} className="hover:bg-papel">
                <td className="px-5 py-2 font-medium text-tinta tabular-nums sm:px-6">
                  {l.prestacao}
                </td>
                <td className="px-3 py-2 tabular-nums">{l.vencimento}</td>
                <td className="px-3 py-2 text-right tabular-nums">
                  {l.valor !== null ? formatarReais(l.valor) : "—"}
                </td>
                <td className="px-3 py-2 text-right tabular-nums">
                  {l.saldo === 0
                    ? formatarReais(0)
                    : valorPrestacao !== null
                      ? formatarReais(valorPrestacao)
                      : "—"}
                </td>
                <td className="px-3 py-2 text-suave tabular-nums">{l.pagamento ?? "—"}</td>
                <td className="px-3 py-2">
                  <span className={`rounded-md px-2 py-0.5 text-xs font-semibold ${s.classe}`}>
                    {s.texto}
                  </span>
                </td>
                <td className="px-5 py-2 text-right sm:px-6">
                  {g ? (
                    <a
                      href={`/parcelamentos/pgfn/emissoes/${g.id}/pdf`}
                      className="text-sm font-medium text-turquesa hover:underline"
                    >
                      Baixar
                    </a>
                  ) : (
                    <span className="text-apagado">—</span>
                  )}
                  {g?.enviadaCliente && <span className="block text-xs text-ok">Enviada</span>}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function Numero({ rotulo, children }: { rotulo: string; children: React.ReactNode }) {
  return (
    <div className="rounded-xl bg-(--color-superficie) px-4 py-3 ring-1 ring-linha">
      <p className="text-xs text-suave">{rotulo}</p>
      <div className="mt-1 text-lg font-bold text-tinta tabular-nums">{children}</div>
    </div>
  );
}
