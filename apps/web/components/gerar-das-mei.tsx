"use client";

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
  const [gerando, setGerando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const repetido = jaGerados.includes(periodo);

  async function gerar() {
    setGerando(true);
    setErro(null);
    try {
      const r = await fetch(`/mei/${encodeURIComponent(cnpj)}/das`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ periodo }),
      });
      if (!r.ok) {
        const d = (await r.json().catch(() => null)) as RespostaErroIntegra | null;
        setErro(d?.erro ?? `Falha ao gerar (HTTP ${r.status}).`);
        return;
      }
      const url = URL.createObjectURL(await r.blob());
      const link = document.createElement("a");
      link.href = url;
      link.download = `das-mei-${cnpj}-${periodo}.pdf`;
      link.click();
      URL.revokeObjectURL(url);
      router.refresh();
    } catch {
      setErro("Sem conexão com o painel.");
    } finally {
      setGerando(false);
    }
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-end gap-3">
        <label className="block">
          <span className="mb-1 block text-xs font-medium text-suave">Mês de apuração</span>
          <input
            type="month"
            className={campo}
            value={periodo}
            onChange={(e) => setPeriodo(e.target.value)}
            required
          />
        </label>
        <button
          type="button"
          onClick={gerar}
          disabled={gerando || !periodo}
          className="rounded-full bg-turquesa px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-oceano-claro disabled:opacity-60"
        >
          {gerando ? "Gerando…" : "Gerar DAS-MEI"}
        </button>
      </div>
      <p className="text-xs text-suave">
        Cada geração é uma emissão cobrada no Integra Contador.
        {repetido && " Este mês já tem guia gerada: gerar de novo é outra emissão."}
      </p>
      {erro && (
        <p role="alert" className="text-sm text-critico">
          {erro}
        </p>
      )}
    </div>
  );
}
