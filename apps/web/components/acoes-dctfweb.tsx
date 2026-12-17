"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

import type { GuiaComReciboDctfweb, RespostaErroIntegra } from "@/lib/tipos";

const campo =
  "rounded-lg border border-linha bg-(--color-superficie) px-3 py-2 text-sm text-tinta focus:border-turquesa focus:outline-none focus:ring-2 focus:ring-turquesa/30";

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

function base64ParaBlob(b64: string): Blob {
  const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
  return new Blob([bytes], { type: "application/pdf" });
}

function salvar(blob: Blob, nome: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = nome;
  link.click();
  // Dá tempo ao navegador de começar o download antes de liberar a URL.
  setTimeout(() => URL.revokeObjectURL(url), 1_000);
}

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
      if (acao === "guia") {
        // A guia vem com o recibo quando ele foi consultado agora (mês ainda sem recibo).
        const d = (await r.json()) as GuiaComReciboDctfweb;
        if (d.recibo) salvar(base64ParaBlob(d.recibo), `recibo-dctfweb-${cnpj}-${periodo}.pdf`);
        salvar(base64ParaBlob(d.guia), `guia-dctfweb-${cnpj}-${periodo}.pdf`);
      } else {
        salvar(await r.blob(), `recibo-dctfweb-${cnpj}-${periodo}.pdf`);
      }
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
          {rodando === "recibo" ? "Consultando…" : "Recibo"}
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
        Gerar a guia consulta o recibo antes: sem recibo (mês não declarado), a guia não é pedida e
        o mês fica como não declarado. Recibo é consulta e guia é emissão, ambas cobradas no Integra
        Contador.
      </p>
      {erro && (
        <p role="alert" className="text-sm text-critico">
          {erro}
        </p>
      )}
    </div>
  );
}
