"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

import { reais } from "@/lib/formatar";
import type { MeiDoCliente } from "@/lib/tipos";

const mesBr = (m: string) => m.split("-").reverse().join("/");

/** Os últimos meses do DAS-MEI (pago ✓ / em aberto) e o botão que consulta de novo. */
export function MesesMei({
  cnpj,
  meses,
  hoje,
}: {
  cnpj: string;
  meses: MeiDoCliente["meses"];
  hoje: string;
}) {
  const router = useRouter();
  const [rodando, setRodando] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; texto: string } | null>(null);

  async function consultar() {
    setRodando(true);
    setMsg(null);
    try {
      const r = await fetch(`/mei/${encodeURIComponent(cnpj)}/meses`, { method: "POST" });
      const d = (await r.json().catch(() => null)) as {
        pago?: number;
        aberto?: number;
        nao_optante?: number;
        erro?: string;
      } | null;
      if (!r.ok) {
        setMsg({ ok: false, texto: d?.erro ?? `Não foi possível consultar (HTTP ${r.status}).` });
        return;
      }
      setMsg({
        ok: true,
        texto: `${d?.pago ?? 0} pago(s), ${d?.aberto ?? 0} em aberto${d?.nao_optante ? `, ${d.nao_optante} fora do SIMEI` : ""}.`,
      });
      router.refresh();
    } catch {
      setMsg({ ok: false, texto: "Sem conexão com o painel." });
    } finally {
      setRodando(false);
    }
  }

  return (
    <div className="space-y-3">
      {meses.length === 0 ? (
        <p className="text-sm text-suave">Ainda não consultado.</p>
      ) : (
        <div className="grid grid-cols-3 gap-2 sm:grid-cols-4 lg:grid-cols-6">
          {[...meses].reverse().map((m) => {
            const vencido = m.situacao === "aberto" && m.vencimento !== null && m.vencimento < hoje;
            return (
              <div
                key={m.periodo}
                className={`rounded-xl px-3 py-2 text-center ring-1 ${
                  m.situacao === "pago"
                    ? "bg-ok-suave ring-ok/30"
                    : vencido
                      ? "bg-critico-suave ring-critico/30"
                      : "bg-alerta-suave ring-alerta-texto/30"
                }`}
              >
                <p className="text-xs font-medium text-tinta tabular-nums">{mesBr(m.periodo)}</p>
                <p
                  className={`text-sm font-semibold ${m.situacao === "pago" ? "text-ok" : vencido ? "text-critico" : "text-alerta-texto"}`}
                >
                  {m.situacao === "pago" ? "✓ Pago" : vencido ? "Vencido" : "Em aberto"}
                </p>
                {m.valor !== null && (
                  <p className="text-xs text-suave tabular-nums">{reais(m.valor)}</p>
                )}
              </div>
            );
          })}
        </div>
      )}
      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={consultar}
          disabled={rodando}
          className="rounded-full border border-linha px-4 py-2 text-sm font-medium text-tinta hover:border-turquesa hover:text-turquesa disabled:opacity-60"
        >
          {rodando ? "Consultando 12 meses…" : "Atualizar 12 meses"}
        </button>
        {msg && (
          <span role="status" className={`text-xs ${msg.ok ? "text-ok" : "text-critico"}`}>
            {msg.texto}
          </span>
        )}
      </div>
    </div>
  );
}
