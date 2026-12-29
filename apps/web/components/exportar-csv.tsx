"use client";

type Celula = string | number | null | undefined;

/** Valor no formato do Excel em português: número com vírgula, texto entre aspas se precisar. */
function celula(v: Celula): string {
  if (v === null || v === undefined) return "";
  const t = typeof v === "number" ? String(v).replace(".", ",") : v;
  return /[";\n]/.test(t) ? `"${t.replaceAll('"', '""')}"` : t;
}

/** Baixa as linhas como CSV (separador ";" e BOM, que o Excel em pt-BR abre direto). */
export function ExportarCsv({
  arquivo,
  cabecalho,
  linhas,
}: {
  arquivo: string;
  cabecalho: string[];
  linhas: Celula[][];
}) {
  function baixar() {
    const csv = [cabecalho, ...linhas].map((l) => l.map(celula).join(";")).join("\r\n");
    const url = URL.createObjectURL(new Blob([`﻿${csv}`], { type: "text/csv;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `${arquivo}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }
  return (
    <button
      type="button"
      onClick={baixar}
      disabled={linhas.length === 0}
      className="rounded-lg px-3 py-2 text-sm font-medium text-tinta ring-1 ring-linha transition-colors hover:text-turquesa disabled:opacity-50"
    >
      Exportar
    </button>
  );
}
