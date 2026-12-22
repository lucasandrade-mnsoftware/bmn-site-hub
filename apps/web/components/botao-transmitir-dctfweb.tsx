"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

const mesBr = (m: string) => m.split("-").reverse().join("/");
const campo =
  "rounded-lg border border-linha bg-(--color-superficie) px-3 py-2 text-sm text-tinta focus:border-turquesa focus:outline-none";

/** Escolhe o mês em andamento, pede o CNPJ como confirmação e transmite (ato oficial). */
export function BotaoTransmitirDctfweb({ cnpj, meses }: { cnpj: string; meses: string[] }) {
  const router = useRouter();
  const [escolhido, setPeriodo] = useState("");
  // O select mostra o 1º mês mesmo sem escolha: o valor enviado tem de ser o mesmo.
  const periodo = meses.includes(escolhido) ? escolhido : (meses[0] ?? "");
  const [confirmacao, setConfirmacao] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; texto: string } | null>(null);
  const confere = confirmacao.replace(/\D/g, "") === cnpj;

  async function transmitir() {
    setEnviando(true);
    setMsg(null);
    try {
      const r = await fetch(`/dctfweb/${encodeURIComponent(cnpj)}/transmitir`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ periodo, confirmacao }),
      });
      const d = (await r.json().catch(() => null)) as {
        numeroRecibo?: string | null;
        erro?: string;
      } | null;
      if (!r.ok) {
        setMsg({ ok: false, texto: d?.erro ?? `Não foi possível transmitir (HTTP ${r.status}).` });
        return;
      }
      setMsg({
        ok: true,
        texto: `DCTFWeb de ${mesBr(periodo)} transmitida${d?.numeroRecibo ? `: recibo nº ${d.numeroRecibo}` : ""}. Consulte o Recibo para baixar o PDF.`,
      });
      setConfirmacao("");
      router.refresh();
    } catch {
      setMsg({ ok: false, texto: "Sem conexão com o painel." });
    } finally {
      setEnviando(false);
    }
  }

  if (meses.length === 0) return null;
  return (
    <div className="space-y-2 rounded-xl p-3 ring-1 ring-critico/40">
      <div className="flex flex-wrap items-end gap-3">
        <label className="block">
          <span className="mb-1 block text-xs font-medium text-suave">Mês em andamento</span>
          <select className={campo} value={periodo} onChange={(e) => setPeriodo(e.target.value)}>
            {meses.map((m) => (
              <option key={m} value={m}>
                {mesBr(m)}
              </option>
            ))}
          </select>
        </label>
        <label className="block">
          <span className="mb-1 block text-xs font-medium text-suave">
            Digite o CNPJ do cliente para confirmar
          </span>
          <input
            className={`${campo} tabular-nums`}
            value={confirmacao}
            onChange={(e) => setConfirmacao(e.target.value)}
            inputMode="numeric"
            autoComplete="off"
          />
        </label>
        <button
          type="button"
          onClick={transmitir}
          disabled={!confere || enviando}
          className="rounded-full bg-critico px-4 py-2 text-sm font-medium text-white transition-opacity disabled:opacity-40"
        >
          {enviando ? "Transmitindo…" : `Transmitir ${mesBr(periodo)}`}
        </button>
      </div>
      <p className="text-xs text-apagado">
        Ato oficial e sem volta (corrige só com retificadora). Só administrador.
      </p>
      {msg && (
        <p role="status" className={`text-sm ${msg.ok ? "text-ok" : "text-critico"}`}>
          {msg.texto}
        </p>
      )}
    </div>
  );
}
