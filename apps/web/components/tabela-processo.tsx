"use client";

import Link from "next/link";
import { type ReactNode, useMemo, useState } from "react";

import type { EstadoProcesso } from "@/lib/painel-cliente";
import { COR_ESTADO, ORDEM_ESTADO } from "./monitor-ui";

/** Uma linha da tabela de um processo: o cliente, a situação e as colunas do processo. */
export type LinhaProcesso = {
  cnpj: string;
  nome: string;
  documento: string;
  estado: EstadoProcesso;
  /** Texto do selo (ex.: "Em dia", "2 DAS vencidos"). */
  situacao: string;
  /** As três colunas padrão, nesta ordem: Último mês, Valor, Última consulta ("—" se não houver). */
  celulas: ReactNode[];
  /** Para onde a lupa leva (histórico do cliente neste processo). */
  href: string;
};

const ROTULO_FILTRO: Record<EstadoProcesso, string> = {
  em_dia: "Em dia",
  pendente: "Pendentes",
  atencao: "Atenção",
  sem_dados: "Sem dados",
};

/**
 * Tabela-padrão das abas de processo (fluxo MonitorHub): busca por nome/CNPJ, filtro por
 * situação (os próprios indicadores), selo colorido e a lupa que abre o cliente.
 */
/** Colunas iguais em todas as páginas de processo. */
const COLUNAS = ["Último mês", "Valor", "Última consulta"];

export function TabelaProcesso({ linhas, vazio }: { linhas: LinhaProcesso[]; vazio: ReactNode }) {
  const [busca, setBusca] = useState("");
  const [filtro, setFiltro] = useState<EstadoProcesso | null>(null);

  const contagem = useMemo(() => {
    const c: Record<EstadoProcesso, number> = { em_dia: 0, pendente: 0, atencao: 0, sem_dados: 0 };
    for (const l of linhas) c[l.estado]++;
    return c;
  }, [linhas]);

  const termo = busca.trim().toLowerCase();
  const digitos = termo.replace(/\D/g, "");
  const visiveis = linhas.filter(
    (l) =>
      (filtro === null || l.estado === filtro) &&
      (termo === "" ||
        l.nome.toLowerCase().includes(termo) ||
        (digitos.length > 0 && l.cnpj.includes(digitos))),
  );

  return (
    <div className="space-y-4">
      {/* Indicadores: também são o filtro. */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        <Indicador
          rotulo="Total"
          valor={linhas.length}
          ativo={filtro === null}
          onClick={() => setFiltro(null)}
        />
        {ORDEM_ESTADO.map((e) => (
          <Indicador
            key={e}
            rotulo={ROTULO_FILTRO[e]}
            valor={contagem[e]}
            cor={COR_ESTADO[e]}
            ativo={filtro === e}
            onClick={() => setFiltro(filtro === e ? null : e)}
          />
        ))}
      </div>

      <label className="relative block max-w-md">
        <span className="sr-only">Pesquisar clientes</span>
        <input
          type="search"
          value={busca}
          onChange={(e) => setBusca(e.target.value)}
          placeholder="Filtre por nome ou CNPJ"
          className="w-full rounded-xl border border-linha bg-(--color-superficie) px-4 py-2.5 text-sm text-tinta placeholder:text-apagado focus:border-turquesa focus:outline-none"
        />
      </label>

      {linhas.length === 0 ? (
        <div className="py-10 text-center text-sm text-suave">{vazio}</div>
      ) : (
        <div className="-mx-5 overflow-x-auto sm:-mx-6">
          <table className="w-full min-w-[44rem] text-left text-sm">
            <thead className="border-b border-linha text-xs text-suave">
              <tr>
                <th className="px-5 py-2.5 font-medium sm:px-6">Situação</th>
                <th className="px-3 py-2.5 font-medium">Cliente</th>
                {COLUNAS.map((c) => (
                  <th key={c} className="px-3 py-2.5 font-medium">
                    {c}
                  </th>
                ))}
                <th className="px-5 py-2.5 text-right font-medium sm:px-6">Ações</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-linha">
              {visiveis.map((l) => {
                const cor = COR_ESTADO[l.estado];
                return (
                  <tr key={l.cnpj} className="transition-colors hover:bg-papel">
                    <td className="px-5 py-3 sm:px-6">
                      <span
                        className="inline-block min-w-28 rounded-md px-2.5 py-1 text-center text-xs font-semibold"
                        style={{
                          background: `${cor}22`,
                          color: `color-mix(in srgb, ${cor} 72%, var(--color-tinta))`,
                        }}
                      >
                        {l.situacao}
                      </span>
                    </td>
                    <td className="px-3 py-3">
                      <Link href={l.href} className="font-medium text-tinta hover:text-turquesa">
                        {l.nome}
                      </Link>
                      <p className="text-xs text-apagado tabular-nums">{l.documento}</p>
                    </td>
                    {l.celulas.map((c, i) => (
                      <td key={COLUNAS[i]} className="px-3 py-3 text-suave">
                        {c}
                      </td>
                    ))}
                    <td className="px-5 py-3 text-right sm:px-6">
                      <Link
                        href={`/clientes/${l.cnpj}`}
                        title="Página do cliente"
                        aria-label={`Página do cliente ${l.nome}`}
                        className="inline-grid size-8 place-items-center rounded-lg text-suave ring-1 ring-linha transition-colors hover:text-turquesa"
                      >
                        <svg
                          viewBox="0 0 24 24"
                          className="size-4"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="2"
                        >
                          <circle cx="12" cy="8" r="4" />
                          <path d="M4 20c0-4 4-6 8-6s8 2 8 6" />
                        </svg>
                      </Link>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {visiveis.length === 0 && (
            <p className="py-8 text-center text-sm text-suave">Nenhum cliente neste filtro.</p>
          )}
        </div>
      )}
    </div>
  );
}

function Indicador({
  rotulo,
  valor,
  cor,
  ativo,
  onClick,
}: {
  rotulo: string;
  valor: number;
  cor?: string;
  ativo: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={ativo}
      className={`flex items-center gap-3 rounded-xl px-4 py-3 text-left ring-1 transition-colors ${
        ativo ? "bg-papel ring-turquesa" : "ring-linha hover:bg-papel"
      }`}
    >
      <span className="h-8 w-1 rounded-full" style={{ background: cor ?? "var(--color-suave)" }} />
      <span>
        <span className="block text-xs text-suave">{rotulo}</span>
        <span className="block text-xl font-bold text-tinta tabular-nums">{valor}</span>
      </span>
    </button>
  );
}
