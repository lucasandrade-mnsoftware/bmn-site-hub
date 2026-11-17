"use client";

import { useState } from "react";

import { dataLocal, documento, mesLongo, reais } from "@/lib/formatar";
import type { NfseResumo } from "@/lib/tipos";
import { Abas, CampoBusca, Selecao } from "./filtros";
import { IconeEntrada, IconeSaida } from "./icones";
import { Etiqueta } from "./ui";

type FiltroPapel = "todos" | NfseResumo["papel"];

const POR_PAGINA = 50;
const TODOS_OS_MESES = "todos";

const NOME_PAPEL: Record<NfseResumo["papel"], string> = {
  prestador: "Prestada",
  tomador: "Tomada",
  intermediario: "Intermediada",
};

export function TabelaNfse({ notas }: { notas: NfseResumo[] }) {
  const meses = [...new Set(notas.map((n) => n.competencia.slice(0, 7)))].sort().reverse();
  const clientes = [...new Map(notas.map((n) => [n.cliente, n.clienteNome])).entries()].sort(
    (a, b) => (a[1] ?? "").localeCompare(b[1] ?? ""),
  );

  const [mes, setMes] = useState(meses[0] ?? TODOS_OS_MESES);
  const [papel, setPapel] = useState<FiltroPapel>("todos");
  const [cliente, setCliente] = useState("todos");
  const [busca, setBusca] = useState("");
  const [limite, setLimite] = useState(POR_PAGINA);

  const reiniciar =
    <T,>(definir: (v: T) => void) =>
    (v: T) => {
      definir(v);
      setLimite(POR_PAGINA);
    };

  const termo = busca.trim().toLowerCase();
  const visiveis = notas.filter(
    (n) =>
      (mes === TODOS_OS_MESES || n.competencia.startsWith(mes)) &&
      (papel === "todos" || n.papel === papel) &&
      (cliente === "todos" || n.cliente === cliente) &&
      (termo === "" ||
        (n.prestadorNome ?? "").toLowerCase().includes(termo) ||
        (n.tomadorNome ?? "").toLowerCase().includes(termo) ||
        n.descricaoServico.toLowerCase().includes(termo) ||
        String(n.numero).includes(termo)),
  );

  const validas = visiveis.filter((n) => !n.cancelada);
  const soma = (p: NfseResumo["papel"]) =>
    validas.filter((n) => n.papel === p).reduce((total, n) => total + n.valorServico, 0);

  const totais = [
    { rotulo: "Notas", valor: String(visiveis.length) },
    { rotulo: "Serviços prestados", valor: reais(soma("prestador")) },
    { rotulo: "Serviços tomados", valor: reais(soma("tomador")) },
    { rotulo: "Canceladas", valor: String(visiveis.length - validas.length) },
  ];

  return (
    <>
      <div className="mb-5 flex flex-col gap-3 2xl:flex-row 2xl:items-center 2xl:justify-between">
        <Abas
          rotulo="Filtrar pelo papel do cliente"
          valor={papel}
          aoMudar={reiniciar(setPapel)}
          opcoes={[
            { valor: "todos", rotulo: "Todas" },
            { valor: "prestador", rotulo: "Prestadas" },
            { valor: "tomador", rotulo: "Tomadas" },
          ]}
        />
        <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap">
          <Selecao
            rotulo="Competência"
            valor={mes}
            aoMudar={reiniciar(setMes)}
            opcoes={[
              { valor: TODOS_OS_MESES, rotulo: "Todas as competências" },
              ...meses.map((m) => ({ valor: m, rotulo: mesLongo(m) })),
            ]}
          />
          {clientes.length > 1 && (
            <Selecao
              rotulo="Cliente"
              valor={cliente}
              aoMudar={reiniciar(setCliente)}
              opcoes={[
                { valor: "todos", rotulo: "Todos os clientes" },
                ...clientes.map(([doc, nome]) => ({ valor: doc, rotulo: nome ?? documento(doc) })),
              ]}
            />
          )}
          <CampoBusca
            rotulo="Buscar empresa, serviço ou número"
            valor={busca}
            aoMudar={reiniciar(setBusca)}
          />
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
                Emissão
              </th>
              <th scope="col" className="px-3 pb-3 font-medium">
                Nota
              </th>
              <th scope="col" className="px-3 pb-3 font-medium">
                Prestador → Tomador
              </th>
              <th scope="col" className="px-3 pb-3 font-medium">
                Serviço
              </th>
              <th scope="col" className="px-5 pb-3 text-right font-medium sm:px-6">
                Valor
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-grade">
            {visiveis.slice(0, limite).map((n) => (
              <tr key={`${n.cliente}-${n.chave}`} className="hover:bg-papel/60">
                <td className="px-5 py-3 tabular-nums sm:px-6">
                  <p className="text-tinta">{dataLocal(n.dataEmissao)}</p>
                  <p className="text-xs text-apagado">
                    comp. {mesLongo(n.competencia.slice(0, 7))}
                  </p>
                </td>
                <td className="px-3 py-3">
                  <p className="flex items-center gap-1.5">
                    <span className="inline-flex items-center gap-1 text-suave">
                      {n.papel === "tomador" ? (
                        <IconeEntrada className="size-4 text-serie-entrada" />
                      ) : (
                        <IconeSaida className="size-4 text-serie-saida" />
                      )}
                      <Etiqueta>{NOME_PAPEL[n.papel]}</Etiqueta>
                    </span>
                    <span className="text-tinta tabular-nums">nº {n.numero}</span>
                  </p>
                  {n.cancelada && (
                    <p className="mt-1 text-xs font-medium text-critico">Cancelada</p>
                  )}
                </td>
                <td className="max-w-72 px-3 py-3">
                  <p className="truncate text-tinta" title={n.prestadorNome ?? undefined}>
                    {n.prestadorNome ??
                      (n.prestadorDocumento ? documento(n.prestadorDocumento) : "—")}
                  </p>
                  <p className="truncate text-xs text-suave" title={n.tomadorNome ?? undefined}>
                    →{" "}
                    {n.tomadorNome ??
                      (n.tomadorDocumento
                        ? documento(n.tomadorDocumento)
                        : "Tomador não informado")}
                  </p>
                </td>
                <td className="max-w-80 px-3 py-3">
                  <p className="truncate text-tinta" title={n.descricaoServico}>
                    {n.descricaoServico}
                  </p>
                  <p className="text-xs text-apagado tabular-nums">
                    cód. {n.codigoServico}
                    {n.issRetido ? " · ISS retido" : ""}
                  </p>
                </td>
                <td
                  className={`px-5 py-3 text-right font-medium tabular-nums sm:px-6 ${
                    n.cancelada ? "text-apagado line-through" : "text-tinta"
                  }`}
                >
                  {reais(n.valorServico)}
                  {n.valorIss !== null && !n.cancelada && (
                    <p className="text-xs font-normal text-apagado">ISS {reais(n.valorIss)}</p>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {visiveis.length === 0 && (
          <p className="px-6 py-10 text-center text-sm text-suave">
            Nenhuma NFS-e com esses filtros.
          </p>
        )}
      </div>

      {visiveis.length > limite && (
        <div className="mt-5 text-center">
          <button
            type="button"
            onClick={() => setLimite((l) => l + POR_PAGINA)}
            className="rounded-full border border-turquesa px-5 py-2 text-sm font-medium text-turquesa transition-colors hover:bg-turquesa hover:text-white"
          >
            Mostrar mais ({visiveis.length - limite} restantes)
          </button>
        </div>
      )}
    </>
  );
}
