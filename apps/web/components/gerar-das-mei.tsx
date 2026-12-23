"use client";

import { intervaloMeses } from "@zen/shared";
import { useRouter } from "next/navigation";
import { useState } from "react";

import type { RespostaErroIntegra } from "@/lib/tipos";

const campo =
  "rounded-lg border border-linha bg-(--color-superficie) px-3 py-2 text-sm text-tinta focus:border-turquesa focus:outline-none focus:ring-2 focus:ring-turquesa/30";

/** Mês atual em Recife (AAAA-MM). */
function mesAtual(): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Recife",
    year: "numeric",
    month: "2-digit",
  }).format(new Date());
}

/**
 * Gera o DAS-MEI de um mês no Integra (emissão cobrada) e baixa o PDF. A guia fica
 * registrada no histórico do cliente.
 */
export function GerarDasMei({ cnpj, jaGerados }: { cnpj: string; jaGerados: string[] }) {
  const router = useRouter();
  const [periodo, setPeriodo] = useState(mesAtual);
  const [ate, setAte] = useState(mesAtual);
  const [gerando, setGerando] = useState<string | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const meses = periodo && ate ? intervaloMeses(periodo, ate) : [];
  const repetido = meses.some((m) => jaGerados.includes(m));

  // Um mês por vez; o que falhar fica listado e os outros seguem.
  async function gerar() {
    setErro(null);
    const falhas: string[] = [];
    for (const mes of meses) {
      setGerando(mes);
      try {
        const r = await fetch(`/mei/${encodeURIComponent(cnpj)}/das`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ periodo: mes }),
        });
        if (!r.ok) {
          const d = (await r.json().catch(() => null)) as RespostaErroIntegra | null;
          falhas.push(`${mes.split("-").reverse().join("/")}: ${d?.erro ?? `HTTP ${r.status}`}`);
          continue;
        }
        const url = URL.createObjectURL(await r.blob());
        const link = document.createElement("a");
        link.href = url;
        link.download = `das-mei-${cnpj}-${mes}.pdf`;
        link.click();
        setTimeout(() => URL.revokeObjectURL(url), 1_000);
      } catch {
        falhas.push(`${mes.split("-").reverse().join("/")}: sem conexão com o painel`);
      }
    }
    setGerando(null);
    if (falhas.length) setErro(falhas.join("\n"));
    router.refresh();
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-end gap-3">
        <label className="block">
          <span className="mb-1 block text-xs font-medium text-suave">De</span>
          <input
            type="month"
            className={campo}
            value={periodo}
            onChange={(e) => {
              const v = e.target.value;
              setPeriodo(v);
              if (v && ate && v > ate) setAte(v);
            }}
            required
          />
        </label>
        <label className="block">
          <span className="mb-1 block text-xs font-medium text-suave">Até</span>
          <input
            type="month"
            className={campo}
            value={ate}
            onChange={(e) => {
              const v = e.target.value;
              setAte(v);
              if (v && periodo && v < periodo) setPeriodo(v);
            }}
            required
          />
        </label>
        <button
          type="button"
          onClick={gerar}
          disabled={gerando !== null || meses.length === 0}
          className="rounded-full bg-turquesa px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-oceano-claro disabled:opacity-60"
        >
          {gerando
            ? `Gerando ${gerando.split("-").reverse().join("/")}…`
            : meses.length > 1
              ? `Gerar ${meses.length} DAS-MEI`
              : "Gerar DAS-MEI"}
        </button>
      </div>
      <p className="text-xs text-suave">
        Cada geração é uma emissão cobrada no Integra Contador.
        {repetido && " Algum mês do intervalo já tem guia gerada: gerar de novo é outra emissão."}
      </p>
      {erro && (
        <p role="alert" className="whitespace-pre-line text-sm leading-relaxed text-critico">
          {erro}
        </p>
      )}
    </div>
  );
}
