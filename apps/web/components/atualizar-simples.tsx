"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

/** Botão que consulta de novo o PGDAS-D do ano na Receita e recarrega a página. */
export function AtualizarSimples({ cnpj, ano }: { cnpj: string; ano: number }) {
  const router = useRouter();
  const [rodando, setRodando] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; texto: string } | null>(null);

  async function atualizar() {
    setRodando(true);
    setMsg(null);
    try {
      const r = await fetch(`/simples/${encodeURIComponent(cnpj)}/atualizar`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ano }),
      });
      const d = (await r.json().catch(() => null)) as { meses?: number; erro?: string } | null;
      if (!r.ok) {
        setMsg({ ok: false, texto: d?.erro ?? `Não foi possível atualizar (HTTP ${r.status}).` });
        return;
      }
      setMsg({ ok: true, texto: `Atualizado: ${d?.meses ?? 0} mês(es) com declaração em ${ano}.` });
      router.refresh();
    } catch {
      setMsg({ ok: false, texto: "Sem conexão com o painel." });
    } finally {
      setRodando(false);
    }
  }

  return (
    <div className="flex flex-col items-end gap-1">
      <button
        type="button"
        onClick={atualizar}
        disabled={rodando}
        className="rounded-full bg-turquesa px-4 py-2 text-sm font-medium whitespace-nowrap text-white transition-colors hover:bg-oceano-claro disabled:opacity-60"
      >
        {rodando ? "Atualizando…" : "Atualizar da Receita"}
      </button>
      {msg && (
        <span role="status" className={`text-xs ${msg.ok ? "text-ok" : "text-critico"}`}>
          {msg.texto}
        </span>
      )}
    </div>
  );
}
