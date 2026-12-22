"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";

import { dataLocal } from "@/lib/formatar";
import type { SincronizacaoCliente } from "@/lib/tipos";
import { STATUS_SINCRONIZACAO } from "./cartao-sincronizacao";

/** Não pede de novo ao abrir o cliente se a última terminou há menos que isto. */
const INTERVALO_MS = 6 * 60 * 60_000;

/**
 * Status da sincronização com o Zen no topo do painel do cliente. Ao abrir, pede sozinha se
 * nunca rodou ou se a última terminou há mais de 6 h; enquanto anda, recarrega a cada 4 s.
 */
export function SincronizacaoAuto({
  cnpj,
  sincronizacao,
}: {
  cnpj: string;
  sincronizacao: SincronizacaoCliente | null;
}) {
  const router = useRouter();
  const [erro, setErro] = useState<string | null>(null);
  const pediu = useRef(false);
  const emAndamento = sincronizacao?.status === "na_fila" || sincronizacao?.status === "rodando";

  async function sincronizar(automatica = false) {
    setErro(null);
    try {
      const r = await fetch(`/painel-api/clientes/${cnpj}/sincronizar`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(automatica ? { automatica: true } : {}),
      });
      if (!r.ok) {
        const e = (await r.json().catch(() => null)) as { erro?: string } | null;
        setErro(e?.erro ?? `Falha na API (HTTP ${r.status}).`);
        return;
      }
      router.refresh();
    } catch {
      setErro("Sem conexão com o painel.");
    }
  }

  async function encerrar() {
    if (!confirm("Encerrar a sincronização em andamento?")) return;
    setErro(null);
    const r = await fetch(`/painel-api/clientes/${cnpj}/sincronizacao/encerrar`, {
      method: "POST",
    }).catch(() => null);
    if (!r?.ok) {
      const e = (await r?.json().catch(() => null)) as { erro?: string } | null;
      setErro(e?.erro ?? "Não foi possível encerrar.");
      return;
    }
    router.refresh();
  }

  useEffect(() => {
    if (pediu.current || emAndamento) return;
    const fim = sincronizacao?.terminadoEm ? Date.parse(sincronizacao.terminadoEm) : 0;
    if (Date.now() - fim < INTERVALO_MS) return;
    pediu.current = true;
    void sincronizar(true);
    // biome-ignore lint/correctness/useExhaustiveDependencies: só ao abrir a página
  }, []);

  useEffect(() => {
    if (!emAndamento) return;
    const t = setInterval(() => router.refresh(), 4000);
    return () => clearInterval(t);
  }, [emAndamento, router]);

  const s = sincronizacao ? STATUS_SINCRONIZACAO[sincronizacao.status] : null;
  return (
    <div className="flex flex-col items-end gap-1 text-xs">
      <div className="flex items-center gap-2">
        {s && sincronizacao ? (
          <span
            title={sincronizacao.erro ?? undefined}
            className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 font-medium text-tinta ${s.fundo}`}
          >
            {s.icone}
            {s.rotulo}
          </span>
        ) : (
          <span className="text-(--p-suave)">Nunca sincronizado</span>
        )}
        <button
          type="button"
          onClick={() => sincronizar()}
          disabled={emAndamento}
          className="rounded-full border border-(--p-borda) px-3 py-1.5 font-medium text-(--p-texto) transition-colors hover:border-(--p-acento) hover:text-(--p-acento) disabled:opacity-60"
        >
          {emAndamento ? "Sincronizando…" : "Sincronizar"}
        </button>
        {emAndamento && (
          <button
            type="button"
            onClick={encerrar}
            className="rounded-full border border-(--p-borda) px-3 py-1.5 font-medium text-critico transition-colors hover:border-critico"
          >
            Encerrar
          </button>
        )}
      </div>
      {sincronizacao?.terminadoEm && !emAndamento && (
        <span className="text-(--p-suave)">última: {dataLocal(sincronizacao.terminadoEm)}</span>
      )}
      {erro && <span className="text-critico">{erro}</span>}
    </div>
  );
}
