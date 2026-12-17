"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

const campo =
  "rounded-lg border border-linha bg-(--color-superficie) px-3 py-2 text-sm text-tinta focus:border-turquesa focus:outline-none focus:ring-2 focus:ring-turquesa/30";

/** Mês anterior em Recife (AAAA-MM): a guia do FGTS de um mês vence no seguinte. */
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

/**
 * Pede a emissão das guias do FGTS de uma competência. O robô roda no worker: o pedido
 * entra na fila e a página se atualiza sozinha enquanto houver emissão em andamento.
 */
export function AcoesFgts({ cnpj, emAndamento }: { cnpj: string; emAndamento: boolean }) {
  const router = useRouter();
  const [periodo, setPeriodo] = useState(mesAnterior);
  const [pedindo, setPedindo] = useState(false);
  const [mensagem, setMensagem] = useState<{ ok: boolean; texto: string } | null>(null);

  // Enquanto houver emissão na fila ou rodando, atualiza a cada 5 s.
  useEffect(() => {
    if (!emAndamento) return;
    const t = setInterval(() => router.refresh(), 5_000);
    return () => clearInterval(t);
  }, [emAndamento, router]);

  async function emitir() {
    setPedindo(true);
    setMensagem(null);
    try {
      const r = await fetch(`/painel-api/fgts/${encodeURIComponent(cnpj)}/emitir`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ competencia: periodo }),
      });
      if (!r.ok) {
        const d = (await r.json().catch(() => null)) as { erro?: string } | null;
        setMensagem({ ok: false, texto: d?.erro ?? `Não foi possível pedir (HTTP ${r.status}).` });
        return;
      }
      setMensagem({ ok: true, texto: "Pedido na fila. A página atualiza sozinha." });
      router.refresh();
    } catch {
      setMensagem({ ok: false, texto: "Sem conexão com o painel." });
    } finally {
      setPedindo(false);
    }
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-end gap-3">
        <label className="block">
          <span className="mb-1 block text-xs font-medium text-suave">Competência</span>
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
          onClick={emitir}
          disabled={pedindo || !periodo}
          className="rounded-full bg-turquesa px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-oceano-claro disabled:opacity-60"
        >
          {pedindo ? "Pedindo…" : "Emitir guias do FGTS"}
        </button>
      </div>
      <p className="text-xs text-suave">
        Não há API do FGTS Digital: um robô entra no portal com o certificado (do escritório, ou o
        e-CNPJ da empresa) e emite todas as guias da competência (Mensal, Rescisório e Processo
        Trabalhista). Leva de alguns segundos a poucos minutos.
      </p>
      {mensagem && (
        <p role="status" className={`text-sm ${mensagem.ok ? "text-ok" : "text-critico"}`}>
          {mensagem.texto}
        </p>
      )}
    </div>
  );
}
