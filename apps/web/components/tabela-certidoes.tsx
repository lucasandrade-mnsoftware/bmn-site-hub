"use client";

import { useState } from "react";

import { data, documento } from "@/lib/formatar";
import { type EstadoCertidao, estadoCertidao, GRAVIDADE, prazo } from "@/lib/regras";
import type { Certidao } from "@/lib/tipos";
import { Abas, CampoBusca, Selecao } from "./filtros";
import { Etiqueta, SeloEstado } from "./ui";

type FiltroEstado = "todas" | EstadoCertidao;
type FiltroEsfera = "todas" | "Federal" | "Estadual" | "Municipal";

const ROTULO_ESTADO: Record<EstadoCertidao, string> = {
  irregular: "Irregulares",
  vencida: "Vencidas",
  vencendo: "Vencendo",
  regular: "Regulares",
};

export function TabelaCertidoes({ certidoes, hoje }: { certidoes: Certidao[]; hoje: string }) {
  const [busca, setBusca] = useState("");
  const [estado, setEstado] = useState<FiltroEstado>("todas");
  const [esfera, setEsfera] = useState<FiltroEsfera>("todas");

  const comEstado = certidoes
    .map((c) => ({ ...c, estado: estadoCertidao(c, hoje) }))
    .sort(
      (a, b) =>
        GRAVIDADE.indexOf(a.estado) - GRAVIDADE.indexOf(b.estado) ||
        a.dataValidade.localeCompare(b.dataValidade),
    );

  const termo = busca.trim().toLowerCase();
  const digitos = termo.replace(/[^0-9a-z]/g, "").toUpperCase(); // CNPJ sem máscara
  const doTermo = comEstado.filter(
    (c) =>
      (esfera === "todas" || c.esfera === esfera) &&
      (termo === "" ||
        c.clienteNome.toLowerCase().includes(termo) ||
        c.categoria.toLowerCase().includes(termo) ||
        (digitos.length >= 3 && c.cnpj.includes(digitos))),
  );
  const visiveis = doTermo.filter((c) => estado === "todas" || c.estado === estado);

  return (
    <>
      <div className="mb-5 flex flex-col gap-3 2xl:flex-row 2xl:items-center 2xl:justify-between">
        <Abas
          rotulo="Filtrar por situação"
          valor={estado}
          aoMudar={setEstado}
          opcoes={[
            { valor: "todas", rotulo: "Todas", contagem: doTermo.length },
            ...GRAVIDADE.map((e) => ({
              valor: e,
              rotulo: ROTULO_ESTADO[e],
              contagem: doTermo.filter((c) => c.estado === e).length,
            })),
          ]}
        />
        <div className="flex flex-col gap-3 sm:flex-row">
          <Selecao
            rotulo="Esfera"
            valor={esfera}
            aoMudar={setEsfera}
            opcoes={[
              { valor: "todas", rotulo: "Todas as esferas" },
              { valor: "Federal", rotulo: "Federal" },
              { valor: "Estadual", rotulo: "Estadual" },
              { valor: "Municipal", rotulo: "Municipal" },
            ]}
          />
          <CampoBusca rotulo="Buscar cliente, CNPJ ou certidão" valor={busca} aoMudar={setBusca} />
        </div>
      </div>

      <div className="-mx-5 overflow-x-auto sm:-mx-6">
        <table className="w-full min-w-[860px] text-left text-sm">
          <thead className="border-b border-linha text-xs text-suave">
            <tr>
              <th scope="col" className="px-5 pb-3 font-medium sm:px-6">
                Cliente
              </th>
              <th scope="col" className="px-3 pb-3 font-medium">
                Certidão
              </th>
              <th scope="col" className="px-3 pb-3 font-medium">
                Emissão
              </th>
              <th scope="col" className="px-3 pb-3 font-medium">
                Validade
              </th>
              <th scope="col" className="px-3 pb-3 font-medium">
                Resultado
              </th>
              <th scope="col" className="px-5 pb-3 font-medium sm:px-6">
                Situação
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-grade">
            {visiveis.map((c) => (
              <tr key={c.id} className="hover:bg-papel/60">
                <th scope="row" className="px-5 py-3 font-normal sm:px-6">
                  <p className="font-medium text-tinta">{c.clienteNome}</p>
                  <p className="text-xs text-apagado tabular-nums">{documento(c.cnpj)}</p>
                </th>
                <td className="px-3 py-3">
                  <p className="text-tinta">{c.categoria}</p>
                  <p className="mt-1 flex gap-1.5">
                    <Etiqueta>{c.esfera}</Etiqueta>
                    <Etiqueta>{c.tipoSolicitacao === "manual" ? "Manual" : "Automática"}</Etiqueta>
                  </p>
                </td>
                <td className="px-3 py-3 text-suave tabular-nums">{data(c.dataEmissao)}</td>
                <td className="px-3 py-3 tabular-nums">
                  <p className="text-tinta">{data(c.dataValidade)}</p>
                  <p className="text-xs text-suave">{prazo(hoje, c.dataValidade)}</p>
                </td>
                <td className="px-3 py-3 text-suave">
                  {c.situacao === "negativa"
                    ? "Negativa"
                    : c.status === "Regular"
                      ? "Positiva c/ efeito de negativa"
                      : "Positiva"}
                </td>
                <td className="px-5 py-3 sm:px-6">
                  <SeloEstado estado={c.estado} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {visiveis.length === 0 && (
          <p className="px-6 py-10 text-center text-sm text-suave">
            Nenhuma certidão com esses filtros.
          </p>
        )}
      </div>
    </>
  );
}
