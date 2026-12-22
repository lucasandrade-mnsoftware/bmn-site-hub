"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

import { botao, botaoContorno, campo, mesAtual, mesBr, postar } from "./parcelamentos-pgfn";

/** Gerar a guia de um mês e desativar o parcelamento (no detalhe). */
export function AcoesParcelamentoPgfn({
  id,
  descricao,
  ativo,
  emAndamento,
}: {
  id: number;
  descricao: string;
  ativo: boolean;
  emAndamento: boolean;
}) {
  const router = useRouter();
  const [competencia, setCompetencia] = useState(mesAtual);
  const [ocupado, setOcupado] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; texto: string } | null>(null);

  async function gerar() {
    setOcupado(true);
    const erro = await postar(`pgfn/parcelamentos/${id}/emitir`, { competencia });
    setOcupado(false);
    setMsg(
      erro
        ? { ok: false, texto: erro }
        : {
            ok: true,
            texto: `Guia de ${mesBr(competencia)} na fila: a janela do SISPAR abre no computador do worker.`,
          },
    );
    if (!erro) router.refresh();
  }

  async function desativar() {
    if (!confirm(`Desativar ${descricao}? Ele sai da lista e do "Gerar e enviar guias".`)) return;
    setOcupado(true);
    const erro = await postar(`pgfn/parcelamentos/${id}/desativar`);
    setOcupado(false);
    if (erro) return setMsg({ ok: false, texto: erro });
    router.push("/parcelamentos/pgfn");
  }

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <input
          type="month"
          className={campo}
          value={competencia}
          onChange={(e) => setCompetencia(e.target.value)}
          aria-label="Mês da guia"
        />
        <button
          type="button"
          className={botao}
          onClick={gerar}
          disabled={ocupado || emAndamento || !ativo || !competencia}
        >
          {emAndamento ? "Guia em andamento…" : "Gerar guia do mês"}
        </button>
        {ativo && (
          <button
            type="button"
            className={`${botaoContorno} hover:text-critico`}
            onClick={desativar}
            disabled={ocupado}
          >
            Desativar parcelamento
          </button>
        )}
      </div>
      {msg && (
        <p role="status" className={`text-xs ${msg.ok ? "text-ok" : "text-critico"}`}>
          {msg.texto}
        </p>
      )}
    </div>
  );
}
