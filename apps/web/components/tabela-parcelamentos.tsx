"use client";

import { NOME_SISTEMA_PARCELAMENTO, SISTEMAS_PARCELAMENTO } from "@zen/shared";
import Link from "next/link";
import { useState } from "react";

import { data, dataLocal, documento, mesCurto, mesLongo, reais } from "@/lib/formatar";
import { ritmoParcelamento } from "@/lib/regras";
import type { ParcelamentoResumo } from "@/lib/tipos";
import { Abas, CampoBusca, Selecao } from "./filtros";
import { SeloRitmo } from "./selo-ritmo";
import { Etiqueta } from "./ui";

type FiltroSituacao = "ativos" | "encerrados" | "todos";
type FiltroSistema = "todos" | ParcelamentoResumo["sistema"];

const nomeCliente = (p: ParcelamentoResumo) => p.clienteNome ?? documento(p.cliente);

export function TabelaParcelamentos({
  parcelamentos,
  mesAtual,
}: {
  parcelamentos: ParcelamentoResumo[];
  /** AAAA-MM, calculado no servidor. */
  mesAtual: string;
}) {
  const clientes = [
    ...new Map(parcelamentos.map((p) => [p.cliente, nomeCliente(p)])).entries(),
  ].sort((a, b) => a[1].localeCompare(b[1]));
  const sistemasPresentes = SISTEMAS_PARCELAMENTO.filter((s) =>
    parcelamentos.some((p) => p.sistema === s),
  );

  const [situacao, setSituacao] = useState<FiltroSituacao>("ativos");
  const [sistema, setSistema] = useState<FiltroSistema>("todos");
  const [cliente, setCliente] = useState("todos");
  const [busca, setBusca] = useState("");

  const termo = busca.trim().toLowerCase();
  const filtrados = parcelamentos.filter(
    (p) =>
      (sistema === "todos" || p.sistema === sistema) &&
      (cliente === "todos" || p.cliente === cliente) &&
      (termo === "" ||
        nomeCliente(p).toLowerCase().includes(termo) ||
        p.cliente.includes(termo.replace(/\D/g, "") || "—") ||
        p.situacao.toLowerCase().includes(termo) ||
        String(p.numero) === termo),
  );
  const visiveis = filtrados.filter(
    (p) => situacao === "todos" || (situacao === "ativos" ? p.ativo : !p.ativo),
  );

  const ativos = filtrados.filter((p) => p.ativo);
  const atrasados = ativos.filter((p) => ritmoParcelamento(p, mesAtual) === "atrasado");
  const totais = [
    { rotulo: "Parcelamentos ativos", valor: String(ativos.length) },
    {
      rotulo: "Clientes com parcelamento",
      valor: String(new Set(ativos.map((p) => p.cliente)).size),
    },
    { rotulo: "Com parcelas atrasadas", valor: String(atrasados.length) },
    {
      rotulo: "Já pago nos ativos",
      valor: reais(ativos.reduce((total, p) => total + (p.valorPago ?? 0), 0)),
    },
  ];

  return (
    <>
      <div className="mb-5 flex flex-col gap-3 2xl:flex-row 2xl:items-center 2xl:justify-between">
        <Abas
          rotulo="Filtrar pela situação"
          valor={situacao}
          aoMudar={setSituacao}
          opcoes={[
            { valor: "ativos", rotulo: "Ativos", contagem: ativos.length },
            {
              valor: "encerrados",
              rotulo: "Encerrados",
              contagem: filtrados.length - ativos.length,
            },
            { valor: "todos", rotulo: "Todos", contagem: filtrados.length },
          ]}
        />
        <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap">
          {sistemasPresentes.length > 1 && (
            <Selecao
              rotulo="Modalidade"
              valor={sistema}
              aoMudar={setSistema}
              opcoes={[
                { valor: "todos", rotulo: "Todas as modalidades" },
                ...sistemasPresentes.map((s) => ({
                  valor: s,
                  rotulo: NOME_SISTEMA_PARCELAMENTO[s],
                })),
              ]}
            />
          )}
          {clientes.length > 1 && (
            <Selecao
              rotulo="Cliente"
              valor={cliente}
              aoMudar={setCliente}
              opcoes={[
                { valor: "todos", rotulo: "Todos os clientes" },
                ...clientes.map(([doc, nome]) => ({ valor: doc, rotulo: nome })),
              ]}
            />
          )}
          <CampoBusca rotulo="Buscar cliente, CNPJ ou situação" valor={busca} aoMudar={setBusca} />
        </div>
      </div>

      <dl className="mb-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
        {totais.map((t) => (
          <div key={t.rotulo} className="rounded-xl bg-papel px-4 py-3">
            <dt className="text-xs text-suave">{t.rotulo}</dt>
            <dd className="mt-0.5 font-semibold text-tinta tabular-nums">{t.valor}</dd>
          </div>
        ))}
      </dl>

      <div className="-mx-5 overflow-x-auto sm:-mx-6">
        <table className="w-full min-w-[960px] text-left text-sm">
          <thead className="border-b border-linha text-xs text-suave">
            <tr>
              <th scope="col" className="px-5 pb-3 font-medium sm:px-6">
                Cliente
              </th>
              <th scope="col" className="px-3 pb-3 font-medium">
                Modalidade
              </th>
              <th scope="col" className="px-3 pb-3 font-medium">
                Situação
              </th>
              <th scope="col" className="px-3 pb-3 font-medium">
                Última parcela paga
              </th>
              <th scope="col" className="px-5 pb-3 text-right font-medium sm:px-6">
                Pago até agora
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-grade">
            {visiveis.map((p) => {
              return (
                <tr key={`${p.cliente}-${p.sistema}-${p.numero}`} className="hover:bg-papel/60">
                  <td className="max-w-72 px-5 py-3 sm:px-6">
                    <Link
                      href={`/parcelamentos/${p.cliente}`}
                      className="block truncate font-medium text-turquesa hover:underline"
                      title={`Ver parcelamentos de ${nomeCliente(p)}`}
                    >
                      {nomeCliente(p)}
                    </Link>
                    {p.clienteNome && (
                      <p className="text-xs text-apagado tabular-nums">{documento(p.cliente)}</p>
                    )}
                  </td>
                  <td className="px-3 py-3">
                    <p className="text-tinta">{NOME_SISTEMA_PARCELAMENTO[p.sistema]}</p>
                    <p className="mt-0.5 flex items-center gap-1.5 text-xs text-apagado">
                      <Etiqueta>{p.sistema}</Etiqueta>
                      <span className="tabular-nums">nº {p.numero}</span>
                      <span>· pedido em {data(p.dataPedido)}</span>
                    </p>
                  </td>
                  <td className="px-3 py-3">
                    <p className={p.ativo ? "text-tinta" : "text-suave"}>{p.situacao}</p>
                    <p className="text-xs text-apagado tabular-nums">
                      desde {data(p.dataSituacao)}
                    </p>
                  </td>
                  <td className="px-3 py-3">
                    {p.ultimaParcelaPaga ? (
                      <>
                        <p className="text-tinta tabular-nums">
                          {mesLongo(p.ultimaParcelaPaga)}
                          {p.valorUltimaParcela !== null && (
                            <span className="text-suave"> · {reais(p.valorUltimaParcela)}</span>
                          )}
                        </p>
                        {p.ultimoPagamento && (
                          <p className="text-xs text-apagado tabular-nums">
                            último pagamento em {data(p.ultimoPagamento)}
                          </p>
                        )}
                      </>
                    ) : (
                      <p className="text-apagado">—</p>
                    )}
                    {p.ativo && (
                      <span className="mt-1 block">
                        <SeloRitmo parcelamento={p} mesAtual={mesAtual} />
                      </span>
                    )}
                  </td>
                  <td className="px-5 py-3 text-right tabular-nums sm:px-6">
                    {p.valorPago !== null ? (
                      <>
                        <p className="font-medium text-tinta">{reais(p.valorPago)}</p>
                        <p className="text-xs text-apagado">
                          {p.parcelasPagas} parcela{p.parcelasPagas === 1 ? "" : "s"}
                        </p>
                      </>
                    ) : (
                      <p className="text-xs text-apagado">
                        {p.ativo ? "detalhe não consultado" : "não detalhado (encerrado)"}
                      </p>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {visiveis.length === 0 && (
          <p className="px-6 py-10 text-center text-sm text-suave">
            {parcelamentos.length === 0
              ? "Nenhum parcelamento no banco. Rode: pnpm --filter @zen/ingest sync:parcelamentos --cnpj <CNPJ>"
              : "Nenhum parcelamento com esses filtros."}
          </p>
        )}
      </div>

      <p className="mt-5 text-xs text-apagado">
        Situação na Receita em{" "}
        {parcelamentos.length > 0
          ? dataLocal(
              parcelamentos
                .map((p) => p.sincronizadoEm)
                .sort()
                .at(-1) ?? "",
            )
          : "—"}
        . “Atrasada” quer dizer dois meses ou mais desde a ultima parcela paga (referencia:{" "}
        {mesCurto(mesAtual)}); confira no e-CAC antes de agir.
      </p>
    </>
  );
}
