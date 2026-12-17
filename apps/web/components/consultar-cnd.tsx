"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

/** "Consultar agora": nova consulta da certidão federal (cobrada), e a ficha recarrega. */
export function ConsultarCnd({ cnpj, jaConsultada }: { cnpj: string; jaConsultada: boolean }) {
  const router = useRouter();
  const [rodando, setRodando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  async function consultar() {
    setRodando(true);
    setErro(null);
    try {
      const r = await fetch(`/clientes/${encodeURIComponent(cnpj)}/cnd`, { method: "POST" });
      if (!r.ok) {
        const d = (await r.json().catch(() => null)) as { erro?: string } | null;
        setErro(d?.erro ?? `Não foi possível consultar (HTTP ${r.status}).`);
        return;
      }
      router.refresh();
    } catch {
      setErro("Sem conexão com o painel.");
    } finally {
      setRodando(false);
    }
  }

  return (
    <div className="flex flex-col items-start gap-1">
      <button
        type="button"
        onClick={consultar}
        disabled={rodando}
        className="rounded-full bg-turquesa px-3 py-1 text-xs font-medium text-white transition-colors hover:bg-oceano-claro disabled:opacity-60"
      >
        {rodando ? "Consultando…" : jaConsultada ? "Consultar de novo" : "Consultar agora"}
      </button>
      {erro && (
        <p role="alert" className="text-xs text-critico">
          {erro}
        </p>
      )}
    </div>
  );
}
