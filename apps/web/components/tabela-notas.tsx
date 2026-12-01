"use client";

import { usePathname, useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import { data, documento, mesLongo, NOME_MODELO, reais } from "@/lib/formatar";
import type { NotaResumo, PainelNotas } from "@/lib/tipos";
import { Abas, CampoBusca, Selecao } from "./filtros";
import { IconeEntrada, IconeSaida } from "./icones";
import { Etiqueta } from "./ui";

type FiltroMovimento = "todos" | NotaResumo["movimento"];

const POR_PAGINA = 50;

/**
 * Notas de um modelo num mês. O mês fica no endereço (?mes=AAAA-MM) e vem do servidor;
 * movimento e busca filtram aqui, no navegador.
 */
export function TabelaNotas({ painel }: { painel: PainelNotas }) {
  const { notas, meses, mes } = painel;
  const router = useRouter();
  const caminho = usePathname();
  const [carregando, iniciar] = useTransition();

  const [movimento, setMovimento] = useState<FiltroMovimento>("todos");
  const [busca, setBusca] = useState("");
  const [limite, setLimite] = useState(POR_PAGINA);

  function trocarMes(novo: string) {
    setLimite(POR_PAGINA);
    iniciar(() => router.push(`${caminho}?mes=${novo}`, { scroll: false }));
  }

  const termo = busca.trim().toLowerCase();
  const visiveis = notas.filter(
    (n) =>
      (movimento === "todos" || n.movimento === movimento) &&
      (termo === "" ||
        (n.clienteNome ?? "").toLowerCase().includes(termo) ||
        n.cliente.includes(termo.replace(/\D/g, "") || "–") ||
        n.emitenteNome.toLowerCase().includes(termo) ||
        (n.destinatarioNome ?? "").toLowerCase().includes(termo) ||
        String(n.numero).includes(termo)),
  );

  const validas = visiveis.filter((n) => !n.cancelada);
  const soma = (mov: NotaResumo["movimento"]) =>
    validas.filter((n) => n.movimento === mov).reduce((total, n) => total + n.valor, 0);

  const totais = [
    { rotulo: "Documentos", valor: String(visiveis.length) },
    { rotulo: "Entradas", valor: reais(soma("entrada")) },
    { rotulo: "Saídas", valor: reais(soma("saida")) },
    { rotulo: "Canceladas", valor: String(visiveis.length - validas.length) },
  ];

  // Mês pedido pelo endereço que não tem notas: aparece na lista para o seletor não mentir.
  const opcoesMes =
    meses.some((m) => m.mes === mes) || !mes ? meses : [{ mes, quantidade: 0 }, ...meses];

  return (
    <div className={carregando ? "opacity-60 transition-opacity" : "transition-opacity"}>
      <div className="mb-5 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <Abas
          rotulo="Filtrar por movimento"
          valor={movimento}
          aoMudar={(v) => {
            setMovimento(v);
            setLimite(POR_PAGINA);
          }}
          opcoes={[
            { valor: "todos", rotulo: "Todas" },
            { valor: "entrada", rotulo: "Entradas" },
            { valor: "saida", rotulo: "Saídas" },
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
          <CampoBusca rotulo="Buscar cliente, empresa ou número" valor={busca} aoMudar={setBusca} />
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
                Documento
              </th>
              <th scope="col" className="px-3 pb-3 font-medium">
                Emitente → Destinatário
              </th>
              <th scope="col" className="px-3 pb-3 font-medium">
                Movimento
              </th>
              <th scope="col" className="px-5 pb-3 text-right font-medium sm:px-6">
                Valor
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-grade">
            {visiveis.slice(0, limite).map((n) => (
              <tr key={`${n.cliente}-${n.chave}`} className="hover:bg-papel/60">
                <td className="px-5 py-3 text-suave tabular-nums sm:px-6">{data(n.dataEmissao)}</td>
                <th scope="row" className="px-3 py-3 font-normal">
                  <p className="font-medium text-tinta">{n.clienteNome ?? "Fora do cadastro"}</p>
                  <p className="text-xs text-apagado tabular-nums">{documento(n.cliente)}</p>
                </th>
                <td className="px-3 py-3">
                  <p className="flex items-center gap-1.5">
                    <Etiqueta>{NOME_MODELO[n.modelo]}</Etiqueta>
                    <span className="text-tinta tabular-nums">
                      nº {n.numero} · série {n.serie}
                    </span>
                  </p>
                  {n.cancelada && (
                    <p className="mt-1 text-xs font-medium text-critico">
                      Cancelada{n.arquivoId === null ? " · sem XML" : ""}
                    </p>
                  )}
                </td>
                <td className="max-w-72 px-3 py-3">
                  <p className="truncate text-tinta">{n.emitenteNome}</p>
                  <p className="truncate text-xs text-suave">
                    → {n.destinatarioNome ?? "Consumidor não identificado"}
                  </p>
                </td>
                <td className="px-3 py-3">
                  <span className="inline-flex items-center gap-1.5 text-suave">
                    {n.movimento === "entrada" ? (
                      <IconeEntrada className="size-4 text-serie-entrada" />
                    ) : (
                      <IconeSaida className="size-4 text-serie-saida" />
                    )}
                    {n.movimento === "entrada" ? "Entrada" : "Saída"}
                  </span>
                </td>
                <td
                  className={`px-5 py-3 text-right font-medium tabular-nums sm:px-6 ${
                    n.cancelada ? "text-apagado line-through" : "text-tinta"
                  }`}
                >
                  {reais(n.valor)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {visiveis.length === 0 && (
          <p className="px-6 py-10 text-center text-sm text-suave">
            {notas.length === 0 ? "Nenhuma nota neste mês." : "Nenhuma nota com esses filtros."}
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
