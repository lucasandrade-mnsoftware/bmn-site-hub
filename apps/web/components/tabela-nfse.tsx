"use client";

import { usePathname, useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import { data, documento, mesLongo, reais } from "@/lib/formatar";
import type { NfseResumo, PainelNfse } from "@/lib/tipos";
import { Abas, CampoBusca, Selecao } from "./filtros";
import { IconeEntrada, IconeSaida } from "./icones";

type FiltroPapel = "todos" | NfseResumo["papel"];

const POR_PAGINA = 50;

/**
 * NFS-e de um mês, no mesmo formato das NF-e/CT-e. O mês fica no endereço (?mes=AAAA-MM);
 * papel (prestadas/tomadas) e busca filtram aqui, no navegador.
 */
export function TabelaNfse({ painel }: { painel: PainelNfse }) {
  const { notas, meses, mes } = painel;
  const router = useRouter();
  const caminho = usePathname();
  const [carregando, iniciar] = useTransition();

  const [papel, setPapel] = useState<FiltroPapel>("todos");
  const [busca, setBusca] = useState("");
  const [limite, setLimite] = useState(POR_PAGINA);

  function trocarMes(novo: string) {
    setLimite(POR_PAGINA);
    iniciar(() => router.push(`${caminho}?mes=${novo}`, { scroll: false }));
  }

  const termo = busca.trim().toLowerCase();
  const digitos = termo.replace(/\D/g, "");
  const visiveis = notas.filter(
    (n) =>
      (papel === "todos" || n.papel === papel) &&
      (termo === "" ||
        (n.clienteNome ?? "").toLowerCase().includes(termo) ||
        n.prestadorNome.toLowerCase().includes(termo) ||
        (n.tomadorNome ?? "").toLowerCase().includes(termo) ||
        (n.municipio ?? "").toLowerCase().includes(termo) ||
        n.numero.includes(termo) ||
        (digitos.length >= 3 && n.cliente.includes(digitos))),
  );

  const validas = visiveis.filter((n) => !n.cancelada);
  const soma = (p: NfseResumo["papel"]) =>
    validas.filter((n) => n.papel === p).reduce((total, n) => total + n.valorLiquido, 0);

  const totais = [
    { rotulo: "Notas", valor: String(visiveis.length) },
    { rotulo: "Prestadas", valor: reais(soma("prestador")) },
    { rotulo: "Tomadas", valor: reais(soma("tomador")) },
    { rotulo: "Canceladas", valor: String(visiveis.length - validas.length) },
  ];

  // Mês pedido pelo endereço que não tem notas: aparece na lista para o seletor não mentir.
  const opcoesMes =
    meses.some((m) => m.mes === mes) || !mes ? meses : [{ mes, quantidade: 0 }, ...meses];

  return (
    <div className={carregando ? "opacity-60 transition-opacity" : "transition-opacity"}>
      <div className="mb-5 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <Abas
          rotulo="Filtrar por papel do cliente"
          valor={papel}
          aoMudar={(v) => {
            setPapel(v);
            setLimite(POR_PAGINA);
          }}
          opcoes={[
            { valor: "todos", rotulo: "Todas" },
            { valor: "prestador", rotulo: "Prestadas" },
            { valor: "tomador", rotulo: "Tomadas" },
          ]}
        />
        <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap">
          {opcoesMes.length > 0 && mes && (
            <Selecao
              rotulo="Mês de emissão"
              valor={mes}
              aoMudar={trocarMes}
              opcoes={opcoesMes.map((m) => ({
                valor: m.mes,
                rotulo: `${mesLongo(m.mes)} (${m.quantidade})`,
              }))}
            />
          )}
          <CampoBusca
            rotulo="Buscar cliente, empresa, município ou número"
            valor={busca}
            aoMudar={setBusca}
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
        <table className="w-full min-w-[900px] text-left text-sm">
          <thead className="border-b border-linha text-xs text-suave">
            <tr>
              <th scope="col" className="px-5 pb-3 font-medium sm:px-6">
                Emissão
              </th>
              <th scope="col" className="px-3 pb-3 font-medium">
                Cliente
              </th>
              <th scope="col" className="px-3 pb-3 font-medium">
                Nota
              </th>
              <th scope="col" className="px-3 pb-3 font-medium">
                Prestador → Tomador
              </th>
              <th scope="col" className="px-3 pb-3 font-medium">
                Papel
              </th>
              <th scope="col" className="px-5 pb-3 text-right font-medium sm:px-6">
                Valor líquido
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-grade">
            {visiveis.slice(0, limite).map((n) => (
              <tr key={`${n.cliente}-${n.zenId}`} className="hover:bg-papel/60">
                <td className="px-5 py-3 text-suave tabular-nums sm:px-6">
                  {data(n.dataEmissao)}
                  {n.competencia.slice(0, 7) !== n.dataEmissao.slice(0, 7) && (
                    <p className="text-xs text-apagado">
                      comp. {n.competencia.slice(5, 7)}/{n.competencia.slice(0, 4)}
                    </p>
                  )}
                </td>
                <th scope="row" className="px-3 py-3 font-normal">
                  <p className="font-medium text-tinta">{n.clienteNome ?? "Fora do cadastro"}</p>
                  <p className="text-xs text-apagado tabular-nums">{documento(n.cliente)}</p>
                </th>
                <td className="px-3 py-3">
                  <p className="text-tinta tabular-nums">nº {n.numero}</p>
                  {n.municipio && <p className="text-xs text-suave">{n.municipio}</p>}
                  {n.cancelada && (
                    <p className="mt-1 text-xs font-medium text-critico">Cancelada</p>
                  )}
                </td>
                <td className="max-w-72 px-3 py-3">
                  <p className="truncate text-tinta">{n.prestadorNome}</p>
                  <p className="truncate text-xs text-suave">
                    → {n.tomadorNome ?? "Tomador não identificado"}
                  </p>
                </td>
                <td className="px-3 py-3">
                  <span className="inline-flex items-center gap-1.5 text-suave">
                    {n.papel === "tomador" ? (
                      <IconeEntrada className="size-4 text-serie-entrada" />
                    ) : (
                      <IconeSaida className="size-4 text-serie-saida" />
                    )}
                    {n.papel === "tomador" ? "Tomada" : "Prestada"}
                  </span>
                </td>
                <td
                  className={`px-5 py-3 text-right font-medium tabular-nums sm:px-6 ${
                    n.cancelada ? "text-apagado line-through" : "text-tinta"
                  }`}
                >
                  {reais(n.valorLiquido)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {visiveis.length === 0 && (
          <p className="px-6 py-10 text-center text-sm text-suave">
            {notas.length === 0 ? "Nenhuma NFS-e neste mês." : "Nenhuma NFS-e com esses filtros."}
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
    </div>
  );
}
