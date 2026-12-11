"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

import type { RespostaErroIntegra } from "@/lib/tipos";

const campo =
  "rounded-lg border border-linha bg-white px-3 py-2 text-sm text-tinta focus:border-turquesa focus:outline-none focus:ring-2 focus:ring-turquesa/30";

/** Mês anterior em Recife (AAAA-MM): a DCTFWeb de um mês é declarada no seguinte. */
function mesAnterior(): string {
  const [a, m] = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Recife",
    year: "numeric",
    month: "2-digit",
  })
    .format(new Date())
    .split("-")
    .map(Number) as [number, number];
  return m === 1 ? `${a - 1}-12` : `${a}-${String(m - 1).padStart(2, "0")}`;
}

type Acao = "recibo" | "guia";

/**
 * Recibo (consulta) e guia (emissão) da DCTFWeb de um mês, na hora, pelo Integra (ambos
 * cobrados). O recibo também atualiza a situação do mês (declarada ou não).
 */
export function AcoesDctfweb({ cnpj }: { cnpj: string }) {
  const router = useRouter();
  const [periodo, setPeriodo] = useState(mesAnterior);
  const [rodando, setRodando] = useState<Acao | null>(null);
  const [erro, setErro] = useState<string | null>(null);

  async function baixar(acao: Acao) {
    setRodando(acao);
    setErro(null);
    try {
      const r = await fetch(`/dctfweb/${encodeURIComponent(cnpj)}/${acao}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ periodo }),
      });
      if (!r.ok) {
        const d = (await r.json().catch(() => null)) as RespostaErroIntegra | null;
        setErro(
          d?.erro ??
            (r.status >= 500
              ? "A Receita ou o servidor não respondeu agora. Tente de novo em instantes."
              : `Não foi possível concluir (HTTP ${r.status}).`),
        );
        router.refresh();
        return;
      }
      const url = URL.createObjectURL(await r.blob());
      const link = document.createElement("a");
      link.href = url;
      link.download = `${acao}-dctfweb-${cnpj}-${periodo}.pdf`;
      link.click();
      URL.revokeObjectURL(url);
      router.refresh();
    } catch {
      setErro("Sem conexão com o painel.");
    } finally {
      setRodando(null);
    }
  }

  const botao = "rounded-full px-4 py-2 text-sm font-medium transition-colors disabled:opacity-60";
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
          onClick={() => baixar("recibo")}
          disabled={rodando !== null || !periodo}
          className={`${botao} border border-linha text-tinta hover:border-turquesa hover:text-turquesa`}
        >
          {rodando === "recibo" ? "Consultando…" : "Recibo (declarou?)"}
        </button>
        <button
          type="button"
          onClick={() => baixar("guia")}
          disabled={rodando !== null || !periodo}
          className={`${botao} bg-turquesa text-white hover:bg-oceano-claro`}
        >
          {rodando === "guia" ? "Gerando…" : "Gerar guia"}
        </button>
      </div>
      <p className="text-xs text-suave">
        Recibo é consulta e guia é emissão: as duas são cobradas no Integra Contador. A guia só sai
        de declaração já transmitida.
      </p>
      {erro && (
        <p role="alert" className="text-sm text-critico">
          {erro}
        </p>
      )}
    </div>
  );
}
