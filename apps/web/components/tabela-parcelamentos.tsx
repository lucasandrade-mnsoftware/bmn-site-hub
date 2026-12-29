"use client";

import { NOME_SISTEMA_PARCELAMENTO } from "@zen/shared";
import Link from "next/link";
import { useMemo, useState } from "react";

import { data, dataLocal, documento, mesCurto, mesLongo, reais } from "@/lib/formatar";
import { ritmoParcelamento } from "@/lib/regras";
import type { ParcelamentoResumo } from "@/lib/tipos";
import { ExportarCsv } from "./exportar-csv";
import { COR_ESTADO } from "./monitor-ui";

/** Situação na tabela (mesmo padrão da PGFN): em dia, com pendências ou encerrado. */
type Situacao = "em_dia" | "pendencias" | "sem_dados" | "encerrado";

const SITUACAO: Record<Situacao, { texto: string; cor: string }> = {
  em_dia: { texto: "Em dia", cor: COR_ESTADO.em_dia },
  pendencias: { texto: "Com pendências", cor: COR_ESTADO.atencao },
  sem_dados: { texto: "Sem detalhe", cor: COR_ESTADO.sem_dados },
  encerrado: { texto: "Encerrado", cor: COR_ESTADO.sem_dados },
};

function situacaoDe(p: ParcelamentoResumo, mesAtual: string): Situacao {
  if (!p.ativo) return "encerrado";
  const r = ritmoParcelamento(p, mesAtual);
  if (r === "em-dia") return "em_dia";
  // Ativo sem nenhum pagamento também é pendência.
  if (r === "atrasado" || r === "sem-pagamento") return "pendencias";
  return "sem_dados";
}

const nomeCliente = (p: ParcelamentoResumo) => p.clienteNome ?? documento(p.cliente);

export function TabelaParcelamentos({
  parcelamentos,
  mesAtual,
}: {
  parcelamentos: ParcelamentoResumo[];
  /** AAAA-MM, calculado no servidor. */
  mesAtual: string;
}) {
  const [busca, setBusca] = useState("");
  // Abre nos ativos com pendência ou em dia; "Encerrados" só pelo indicador.
  const [filtro, setFiltro] = useState<Situacao | null>(null);

  const contagem = useMemo(() => {
    const c: Record<Situacao, number> = { em_dia: 0, pendencias: 0, sem_dados: 0, encerrado: 0 };
    for (const p of parcelamentos) c[situacaoDe(p, mesAtual)]++;
    return c;
  }, [parcelamentos, mesAtual]);
  const ativos = parcelamentos.length - contagem.encerrado;

  const termo = busca.trim().toLowerCase();
  const digitos = termo.replace(/\D/g, "");
  const visiveis = parcelamentos.filter((p) => {
    const s = situacaoDe(p, mesAtual);
    if (filtro === null ? s === "encerrado" : s !== filtro) return false;
    return (
      termo === "" ||
      nomeCliente(p).toLowerCase().includes(termo) ||
      NOME_SISTEMA_PARCELAMENTO[p.sistema].toLowerCase().includes(termo) ||
      (digitos.length > 0 && (p.cliente.includes(digitos) || String(p.numero) === digitos))
    );
  });

  return (
    <div className="space-y-4">
      <div>
        <p className="text-xs text-suave">Parcelamentos na Receita</p>
        <h2 className="text-lg font-semibold text-tinta">Clientes monitorados</h2>
      </div>

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
        <Indicador
          rotulo="Ativos"
          valor={ativos}
          ativo={filtro === null}
          onClick={() => setFiltro(null)}
        />
        {(["em_dia", "pendencias", "sem_dados", "encerrado"] as const).map((k) => (
          <Indicador
            key={k}
            rotulo={SITUACAO[k].texto}
            valor={contagem[k]}
            cor={SITUACAO[k].cor}
            ativo={filtro === k}
            onClick={() => setFiltro(filtro === k ? null : k)}
          />
        ))}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <input
          type="search"
          value={busca}
          onChange={(e) => setBusca(e.target.value)}
          placeholder="Filtre por nome, CNPJ, modalidade ou nº do parcelamento"
          className="w-full max-w-md rounded-lg border border-linha bg-(--color-superficie) px-3 py-2 text-sm text-tinta placeholder:text-apagado focus:border-turquesa focus:outline-none"
        />
        <ExportarCsv
          arquivo="parcelamentos"
          cabecalho={[
            "Cliente",
            "CNPJ",
            "Modalidade",
            "Número",
            "Pedido em",
            "Situação",
            "Parcelas pagas",
            "Total pago",
            "Última parcela paga",
            "Parcelas restantes",
            "Falta pagar",
          ]}
          linhas={visiveis.map((p) => [
            nomeCliente(p),
            documento(p.cliente),
            NOME_SISTEMA_PARCELAMENTO[p.sistema],
            p.numero,
            data(p.dataPedido),
            SITUACAO[situacaoDe(p, mesAtual)].texto,
            p.parcelasPagas,
            p.valorPago,
            p.ultimaParcelaPaga,
            p.restantes?.parcelas,
            p.restantes?.valorPrestacao != null
              ? p.restantes.valorPrestacao * p.restantes.parcelas
              : null,
          ])}
        />
      </div>

      <div className="-mx-5 overflow-x-auto sm:-mx-6">
        <table className="w-full min-w-[46rem] text-left text-[0.8125rem]">
          <thead className="border-b border-linha text-xs text-suave">
            <tr>
              <th className="px-5 py-2.5 font-medium sm:px-6">Situação</th>
              <th className="px-3 py-2.5 font-medium">Cliente</th>
              <th className="px-3 py-2.5 font-medium">Parcelamento</th>
              <th className="px-3 py-2.5 font-medium">Última parcela paga</th>
              <th className="px-3 py-2.5 text-right font-medium">Pago até agora</th>
              <th className="px-3 py-2.5 text-right font-medium">Falta</th>
              <th className="px-5 py-2.5 text-right font-medium sm:px-6">Ações</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-linha">
            {visiveis.map((p) => {
              const s = SITUACAO[situacaoDe(p, mesAtual)];
              return (
                <tr
                  key={`${p.cliente}-${p.sistema}-${p.numero}`}
                  className="transition-colors hover:bg-papel"
                >
                  <td className="px-5 py-2.5 sm:px-6">
                    <span
                      title={`${p.situacao} desde ${data(p.dataSituacao)}`}
                      className="inline-block min-w-28 rounded-md px-2.5 py-1 text-center text-xs font-semibold"
                      style={{
                        background: `${s.cor}22`,
                        color: `color-mix(in srgb, ${s.cor} 72%, var(--color-tinta))`,
                      }}
                    >
                      {s.texto}
                    </span>
                  </td>
                  <td className="max-w-72 px-3 py-2.5">
                    <Link
                      href={`/parcelamentos/${p.cliente}`}
                      className="block truncate font-medium text-tinta hover:text-turquesa"
                    >
                      {nomeCliente(p)}
                    </Link>
                    <div className="text-xs text-apagado tabular-nums">{documento(p.cliente)}</div>
                  </td>
                  <td className="px-3 py-2.5">
                    <div className="text-tinta">{NOME_SISTEMA_PARCELAMENTO[p.sistema]}</div>
                    <div className="text-xs text-suave tabular-nums">
                      nº {p.numero} · pedido em {data(p.dataPedido)}
                    </div>
                  </td>
                  <td className="px-3 py-2.5 text-suave tabular-nums">
                    {p.ultimaParcelaPaga ? (
                      <>
                        {mesLongo(p.ultimaParcelaPaga)}
                        {p.valorUltimaParcela !== null && ` · ${reais(p.valorUltimaParcela)}`}
                      </>
                    ) : (
                      "—"
                    )}
                  </td>
                  <td className="px-3 py-2.5 text-right tabular-nums">
                    {p.valorPago !== null ? (
                      <>
                        <div className="font-medium text-tinta">{reais(p.valorPago)}</div>
                        <div className="text-xs text-apagado">
                          {p.parcelasPagas} parcela{p.parcelasPagas === 1 ? "" : "s"}
                        </div>
                      </>
                    ) : (
                      <span className="text-apagado">—</span>
                    )}
                  </td>
                  <td className="px-3 py-2.5 text-right tabular-nums">
                    {p.restantes ? (
                      <span
                        title={
                          p.restantes.valorPrestacao !== null
                            ? `${p.restantes.parcelas} × ${reais(p.restantes.valorPrestacao)} (última parcela paga ou parcela básica)`
                            : undefined
                        }
                      >
                        <div className="font-medium text-tinta">
                          {p.restantes.valorPrestacao !== null
                            ? reais(p.restantes.valorPrestacao * p.restantes.parcelas)
                            : "—"}
                        </div>
                        <div className="text-xs text-apagado">
                          {p.restantes.parcelas} parcela{p.restantes.parcelas === 1 ? "" : "s"}
                        </div>
                      </span>
                    ) : (
                      <span className="text-apagado">—</span>
                    )}
                  </td>
                  <td className="px-5 py-2.5 text-right sm:px-6">
                    <Link
                      href={`/clientes/${p.cliente}`}
                      title="Página do cliente"
                      aria-label={`Página do cliente ${nomeCliente(p)}`}
                      className="inline-grid size-8 place-items-center rounded-md text-suave ring-1 ring-linha transition-colors hover:text-turquesa"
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
          <p className="py-8 text-center text-sm text-suave">
            {parcelamentos.length === 0
              ? "Nenhum parcelamento no banco. Rode: pnpm --filter @zen/ingest sync:parcelamentos --cnpj <CNPJ>"
              : "Nenhum parcelamento neste filtro."}
          </p>
        )}
      </div>

      <p className="text-xs text-apagado">
        Situação na Receita em{" "}
        {parcelamentos.length > 0
          ? dataLocal(
              parcelamentos
                .map((p) => p.sincronizadoEm)
                .sort()
                .at(-1) as string,
            )
          : "—"}
        . “Com pendências” = dois meses ou mais desde a última parcela paga (referência:{" "}
        {mesCurto(mesAtual)}) ou nenhuma paga; confira no e-CAC antes de agir.
      </p>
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
      className={`flex items-center gap-2.5 rounded-xl px-3 py-2 text-left ring-1 transition-colors ${
        ativo ? "bg-papel ring-turquesa" : "ring-linha hover:bg-papel"
      }`}
    >
      <span className="h-7 w-1 rounded-full" style={{ background: cor ?? "var(--color-suave)" }} />
      <span>
        <span className="block text-xs text-suave">{rotulo}</span>
        <span className="block text-lg font-bold text-tinta tabular-nums">{valor}</span>
      </span>
    </button>
  );
}
