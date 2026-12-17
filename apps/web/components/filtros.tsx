"use client";

/** Controles de filtro compartilhados pelas tabelas (uma linha acima dos dados). */
import type { ReactNode } from "react";

import { IconeBusca } from "./icones";

export function CampoBusca({
  valor,
  aoMudar,
  rotulo,
}: {
  valor: string;
  aoMudar: (v: string) => void;
  rotulo: string;
}) {
  return (
    <label className="relative block w-full sm:w-72">
      <span className="sr-only">{rotulo}</span>
      <IconeBusca className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-apagado" />
      <input
        type="search"
        value={valor}
        onChange={(e) => aoMudar(e.target.value)}
        placeholder={rotulo}
        className="w-full rounded-full border border-linha bg-(--color-superficie) py-2 pr-4 pl-9 text-sm text-tinta placeholder:text-apagado focus:border-turquesa focus:ring-2 focus:ring-turquesa/20 focus:outline-none"
      />
    </label>
  );
}

export function Selecao<T extends string>({
  valor,
  aoMudar,
  rotulo,
  opcoes,
}: {
  valor: T;
  aoMudar: (v: T) => void;
  rotulo: string;
  opcoes: readonly { valor: T; rotulo: string }[];
}) {
  return (
    <label className="block">
      <span className="sr-only">{rotulo}</span>
      <select
        value={valor}
        onChange={(e) => aoMudar(e.target.value as T)}
        aria-label={rotulo}
        className="rounded-full border border-linha bg-(--color-superficie) py-2 pr-8 pl-4 text-sm text-tinta focus:border-turquesa focus:ring-2 focus:ring-turquesa/20 focus:outline-none"
      >
        {opcoes.map((o) => (
          <option key={o.valor} value={o.valor}>
            {o.rotulo}
          </option>
        ))}
      </select>
    </label>
  );
}

/** Grupo de botões exclusivos (abas de filtro), com contagem opcional. */
export function Abas<T extends string>({
  valor,
  aoMudar,
  rotulo,
  opcoes,
}: {
  valor: T;
  aoMudar: (v: T) => void;
  rotulo: string;
  opcoes: readonly { valor: T; rotulo: ReactNode; contagem?: number }[];
}) {
  return (
    <div role="group" aria-label={rotulo} className="flex flex-wrap gap-1.5">
      {opcoes.map((o) => (
        <button
          key={o.valor}
          type="button"
          aria-pressed={valor === o.valor}
          onClick={() => aoMudar(o.valor)}
          className={`inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-sm font-medium transition-colors ${
            valor === o.valor
              ? "border-marinho bg-marinho text-white"
              : "border-linha bg-(--color-superficie) text-suave hover:border-turquesa hover:text-turquesa"
          }`}
        >
          {o.rotulo}
          {o.contagem !== undefined && (
            <span
              className={`rounded-full px-1.5 text-xs tabular-nums ${valor === o.valor ? "bg-white/20" : "bg-papel"}`}
            >
              {o.contagem}
            </span>
          )}
        </button>
      ))}
    </div>
  );
}
