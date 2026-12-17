"use client";

import Link from "next/link";
import { useState } from "react";

import type { Entrega } from "@/lib/monitor";
import { COR_ESTADO } from "./monitor-ui";

type Filtro = "todos" | "atrasados" | "entregues";
const MESES = ["JAN", "FEV", "MAR", "ABR", "MAI", "JUN", "JUL", "AGO", "SET", "OUT", "NOV", "DEZ"];

/** Próximas entregas do mês com o filtro Todos / Atrasados / Entregues. */
export function ProximasEntregas({ entregas, hoje }: { entregas: Entrega[]; hoje: string }) {
  const [filtro, setFiltro] = useState<Filtro>("todos");
  const atrasada = (e: Entrega) => e.prazo < hoje && e.entregues < e.total;
  const completa = (e: Entrega) => e.entregues >= e.total;
  const lista = entregas.filter((e) =>
    filtro === "atrasados" ? atrasada(e) : filtro === "entregues" ? completa(e) : true,
  );

  return (
    <div>
      <div className="mb-4 inline-flex rounded-full bg-papel p-1 ring-1 ring-linha">
        {(
          [
            ["todos", "Todos"],
            ["atrasados", "Atrasados"],
            ["entregues", "Entregues"],
          ] as const
        ).map(([v, r]) => (
          <button
            key={v}
            type="button"
            onClick={() => setFiltro(v)}
            aria-pressed={filtro === v}
            className={`rounded-full px-3 py-1 text-sm font-medium transition-colors ${
              filtro === v ? "bg-turquesa text-white" : "text-suave hover:text-tinta"
            }`}
          >
            {r}
          </button>
        ))}
      </div>
      {lista.length === 0 ? (
        <p className="py-6 text-center text-sm text-suave">Nada neste filtro.</p>
      ) : (
        <ul className="space-y-3">
          {lista.map((e) => {
            const dias = Math.round((Date.parse(e.prazo) - Date.parse(hoje)) / 86_400_000);
            const cor = completa(e)
              ? COR_ESTADO.em_dia
              : dias < 0
                ? COR_ESTADO.atencao
                : COR_ESTADO.pendente;
            const faltam = e.total - e.entregues;
            const texto = `color-mix(in srgb, ${cor} 72%, var(--color-tinta))`;
            return (
              <li key={e.chave}>
                <Link
                  href={e.href}
                  className="flex gap-4 rounded-xl p-3 ring-1 transition-colors hover:bg-papel"
                  style={{ ["--tw-ring-color" as string]: `${cor}66` }}
                >
                  <span
                    className="grid h-14 w-14 shrink-0 place-content-center rounded-lg text-center ring-1"
                    style={{ ["--tw-ring-color" as string]: `${cor}99`, color: texto }}
                  >
                    <span className="text-xl leading-none font-bold tabular-nums">
                      {e.prazo.slice(8, 10)}
                    </span>
                    <span className="text-[0.65rem] font-semibold tracking-wider">
                      {MESES[Number(e.prazo.slice(5, 7)) - 1]}
                    </span>
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-semibold text-tinta">{e.titulo}</span>
                    <span className="block text-xs text-suave">
                      {e.competencia} ·{" "}
                      {dias === 0
                        ? "vence hoje"
                        : dias > 0
                          ? `vence em ${dias} dia(s)`
                          : `venceu há ${-dias} dia(s)`}
                    </span>
                    <span className="mt-2 block h-1.5 overflow-hidden rounded-full bg-grade">
                      <span
                        className="block h-full rounded-full"
                        style={{
                          width: `${(e.entregues / Math.max(e.total, 1)) * 100}%`,
                          background: cor,
                        }}
                      />
                    </span>
                    <span className="mt-1.5 flex items-center justify-between text-xs">
                      <span
                        className="rounded-md px-1.5 py-0.5 font-semibold"
                        style={{ background: `${cor}22`, color: texto }}
                      >
                        {faltam > 0 ? `${faltam} sem entrega` : "Todos entregues"}
                      </span>
                      <span className="text-suave tabular-nums">
                        {e.entregues}/{e.total} entregues
                      </span>
                    </span>
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
