"use client";

import { limparCnpj, NOME_REGIME, REGIMES, type Regime } from "@zen/shared";
import Link from "next/link";
import { useState } from "react";

import { documento } from "@/lib/formatar";
import type { ClienteLista } from "@/lib/tipos";
import { CampoBusca, Selecao } from "./filtros";
import { Etiqueta } from "./ui";

type FiltroRegime = Regime | "todos" | "sem";
type FiltroAtivo = "ativos" | "inativos" | "todos";

/** Sem acento e minúsculo, para a busca. */
const normalizar = (t: string) =>
  t
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase();

export function ListaClientes({ clientes }: { clientes: ClienteLista[] }) {
  const [busca, setBusca] = useState("");
  const [regime, setRegime] = useState<FiltroRegime>("todos");
  const [ativo, setAtivo] = useState<FiltroAtivo>("ativos");

  const termo = normalizar(busca.trim());
  const digitos = limparCnpj(busca);
  const visiveis = clientes.filter(
    (c) =>
      (ativo === "todos" || c.ativo === (ativo === "ativos")) &&
      (regime === "todos" ||
        (regime === "sem" ? c.regimeTributario === null : c.regimeTributario === regime)) &&
      (!termo ||
        normalizar(`${c.nome} ${c.nomeFantasia ?? ""} ${c.cidade ?? ""}`).includes(termo) ||
        (digitos.length >= 3 && c.cnpj.includes(digitos))),
  );

  return (
    <>
      <div className="flex flex-col gap-3 border-b border-grade px-5 py-4 sm:flex-row sm:flex-wrap sm:items-end">
        <CampoBusca valor={busca} aoMudar={setBusca} rotulo="Buscar por nome, cidade ou CNPJ" />
        <Selecao
          rotulo="Regime"
          valor={regime}
          aoMudar={setRegime}
          opcoes={[
            { valor: "todos", rotulo: "Todos os regimes" },
            ...REGIMES.map((r) => ({ valor: r, rotulo: NOME_REGIME[r] })),
            { valor: "sem", rotulo: "Sem regime informado" },
          ]}
        />
        <Selecao
          rotulo="Situação"
          valor={ativo}
          aoMudar={setAtivo}
          opcoes={[
            { valor: "ativos", rotulo: "Ativos" },
            { valor: "inativos", rotulo: "Inativos" },
            { valor: "todos", rotulo: "Ativos e inativos" },
          ]}
        />
        <p className="text-sm text-suave sm:ml-auto sm:pb-2">
          {visiveis.length} de {clientes.length}
        </p>
      </div>

      {visiveis.length === 0 ? (
        <p className="px-6 py-10 text-center text-sm text-suave">
          Nenhum cliente com esses filtros.
        </p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="text-left text-xs text-suave">
              <tr className="border-b border-grade">
                <th className="px-5 py-3 font-medium">Cliente</th>
                <th className="px-5 py-3 font-medium">Cidade</th>
                <th className="px-5 py-3 font-medium">Regime</th>
                <th className="px-5 py-3 font-medium">Acessos</th>
              </tr>
            </thead>
            <tbody>
              {visiveis.map((c) => (
                <tr
                  key={c.cnpj}
                  className={`border-b border-grade last:border-0 hover:bg-papel ${c.ativo ? "" : "text-apagado"}`}
                >
                  <td className="px-5 py-3">
                    <Link
                      href={`/clientes/${c.cnpj}`}
                      className="font-medium text-tinta hover:text-turquesa hover:underline"
                    >
                      {c.nome}
                    </Link>
                    <span className="block text-xs text-apagado tabular-nums">
                      {documento(c.cnpj)}
                      {c.nomeFantasia ? ` · ${c.nomeFantasia}` : ""}
                      {c.ativo ? "" : " · inativo"}
                    </span>
                  </td>
                  <td className="px-5 py-3 text-suave">
                    {[c.cidade, c.estado].filter(Boolean).join(" / ") || "—"}
                  </td>
                  <td className="px-5 py-3">
                    {c.regimeTributario ? (
                      NOME_REGIME[c.regimeTributario]
                    ) : (
                      <span className="text-alerta-texto">Não informado</span>
                    )}
                  </td>
                  <td className="px-5 py-3">
                    <span className="flex flex-wrap gap-1.5">
                      {c.procuracaoEcac && <Etiqueta>e-CAC</Etiqueta>}
                      {c.autXml && <Etiqueta>autXML</Etiqueta>}
                      {c.doZen && <Etiqueta>Zen</Etiqueta>}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
