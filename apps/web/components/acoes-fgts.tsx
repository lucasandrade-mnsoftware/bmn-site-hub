"use client";

import { intervaloMeses } from "@zen/shared";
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
export function AcoesFgts({
  cnpj,
  emAndamento,
  emissaoAberta,
}: {
  cnpj: string;
  emAndamento: boolean;
  /** Pedido na fila ou rodando (para cancelar). */
  emissaoAberta: number | null;
}) {
  const router = useRouter();
  const [periodo, setPeriodo] = useState(mesAnterior);
  const [ate, setAte] = useState(mesAnterior);
  const meses = periodo && ate ? intervaloMeses(periodo, ate) : [];
  const [pedindo, setPedindo] = useState(false);
  const [mensagem, setMensagem] = useState<{ ok: boolean; texto: string } | null>(null);

  // Enquanto houver emissão na fila ou rodando, atualiza a cada 5 s.
  useEffect(() => {
    if (!emAndamento) return;
    const t = setInterval(() => router.refresh(), 5_000);
    return () => clearInterval(t);
  }, [emAndamento, router]);

  async function cancelar() {
    if (!emissaoAberta || !confirm("Cancelar o pedido de guia em andamento?")) return;
    const r = await fetch(`/painel-api/fgts/emissoes/${emissaoAberta}/cancelar`, {
      method: "POST",
    }).catch(() => null);
    const d = r && !r.ok ? ((await r.json().catch(() => null)) as { erro?: string } | null) : null;
    setMensagem(
      r?.ok
        ? { ok: true, texto: "Pedido cancelado." }
        : { ok: false, texto: d?.erro ?? "Não foi possível cancelar." },
    );
    router.refresh();
  }

  // Um pedido por competência; o que falhar fica listado e os outros seguem.
  async function emitir() {
    setPedindo(true);
    setMensagem(null);
    const falhas: string[] = [];
    for (const mes of meses) {
      try {
        const r = await fetch(`/painel-api/fgts/${encodeURIComponent(cnpj)}/emitir`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ competencia: mes }),
        });
        if (!r.ok) {
          const d = (await r.json().catch(() => null)) as { erro?: string } | null;
          falhas.push(`${mes.split("-").reverse().join("/")}: ${d?.erro ?? `HTTP ${r.status}`}`);
        }
      } catch {
        falhas.push(`${mes.split("-").reverse().join("/")}: sem conexão com o painel`);
      }
    }
    setPedindo(false);
    const ok = meses.length - falhas.length;
    setMensagem(
      falhas.length
        ? { ok: false, texto: `${ok} na fila. Falharam:\n${falhas.join("\n")}` }
        : { ok: true, texto: `${ok} pedido(s) na fila. A página atualiza sozinha.` },
    );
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
          onClick={emitir}
          disabled={pedindo || meses.length === 0}
          className="rounded-full bg-turquesa px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-oceano-claro disabled:opacity-60"
        >
          {pedindo
            ? "Pedindo…"
            : meses.length > 1
              ? `Emitir guias de ${meses.length} competências`
              : "Emitir guias do FGTS"}
        </button>
        {emissaoAberta !== null && (
          <button
            type="button"
            onClick={cancelar}
            className="rounded-full px-4 py-2 text-sm font-medium text-critico ring-1 ring-linha transition-colors hover:bg-papel"
          >
            Cancelar pedido
          </button>
        )}
      </div>
      <p className="text-xs text-suave">
        Não há API do FGTS Digital: um robô entra no portal com o certificado (do escritório, ou o
        e-CNPJ da empresa) e emite todas as guias da competência (Mensal, Rescisório e Processo
        Trabalhista). Leva de alguns segundos a poucos minutos.
      </p>
      {mensagem && (
        <p
          role="status"
          className={`whitespace-pre-line text-sm leading-relaxed ${mensagem.ok ? "text-ok" : "text-critico"}`}
        >
          {mensagem.texto}
        </p>
      )}
    </div>
  );
}
