"use client";

import { useState } from "react";

import { mesLongo, reais } from "@/lib/formatar";
import type { ParcelamentoResumo, ParcelasParaEmitir, RespostaErroIntegra } from "@/lib/tipos";
import { IconeAlerta, IconeSincronizar } from "./icones";

type Estado =
  | { tipo: "inicial" }
  | { tipo: "carregando" }
  | { tipo: "pronto"; dados: ParcelasParaEmitir }
  | { tipo: "erro"; mensagem: string };

async function mensagemDeErro(resposta: Response): Promise<string> {
  const corpo = (await resposta.json().catch(() => null)) as RespostaErroIntegra | null;
  return corpo?.erro ?? `Falha ao falar com a API (HTTP ${resposta.status}).`;
}

/**
 * Parcelas em aberto e download do DAS. Tudo sob demanda: cada consulta e cada guia
 * emitida são cobradas pelo Integra Contador.
 */
export function GuiasParcelamento({
  cnpj,
  sistema,
  mesAtual,
}: {
  cnpj: string;
  sistema: ParcelamentoResumo["sistema"];
  /** AAAA-MM */
  mesAtual: string;
}) {
  const [estado, setEstado] = useState<Estado>({ tipo: "inicial" });
  const [baixando, setBaixando] = useState<string | null>(null);
  const [erroGuia, setErroGuia] = useState<{ mes: string; mensagem: string } | null>(null);

  async function consultar() {
    setEstado({ tipo: "carregando" });
    setErroGuia(null);
    try {
      const r = await fetch(
        `/parcelamentos/${encodeURIComponent(cnpj)}/parcelas?sistema=${encodeURIComponent(sistema)}`,
        { method: "POST" },
      );
      if (!r.ok) {
        setEstado({ tipo: "erro", mensagem: await mensagemDeErro(r) });
        return;
      }
      setEstado({ tipo: "pronto", dados: (await r.json()) as ParcelasParaEmitir });
    } catch {
      setEstado({ tipo: "erro", mensagem: "Sem conexão com o painel." });
    }
  }

  async function baixar(mes: string) {
    setBaixando(mes);
    setErroGuia(null);
    try {
      const r = await fetch(`/parcelamentos/${encodeURIComponent(cnpj)}/guia`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sistema, parcela: mes }),
      });
      if (!r.ok) {
        setErroGuia({ mes, mensagem: await mensagemDeErro(r) });
        return;
      }
      const url = URL.createObjectURL(await r.blob());
      const link = document.createElement("a");
      link.href = url;
      link.download = `das-${sistema.toLowerCase()}-${cnpj}-${mes}.pdf`;
      link.click();
      // Dá tempo ao navegador de começar o download antes de liberar a memória.
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
    } catch {
      setErroGuia({ mes, mensagem: "Sem conexão com o painel." });
    } finally {
      setBaixando(null);
    }
  }

  if (estado.tipo === "inicial" || estado.tipo === "carregando") {
    return (
      <div className="flex flex-col gap-2 rounded-xl border border-dashed border-turquesa/50 bg-turquesa-suave/40 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-sm text-oceano">
          Consulte na Receita as parcelas em aberto para emitir a guia (DAS).
          <span className="block text-xs text-suave">Cada consulta e cada guia são cobradas.</span>
        </p>
        <button
          type="button"
          onClick={consultar}
          disabled={estado.tipo === "carregando"}
          className="inline-flex shrink-0 items-center justify-center gap-2 rounded-full bg-turquesa px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-oceano disabled:opacity-60"
        >
          <IconeSincronizar
            className={`size-4 ${estado.tipo === "carregando" ? "animate-spin" : ""}`}
          />
          {estado.tipo === "carregando" ? "Consultando…" : "Ver parcelas em aberto"}
        </button>
      </div>
    );
  }

  if (estado.tipo === "erro") {
    return (
      <div className="rounded-xl bg-critico-suave px-4 py-3 text-sm text-tinta">
        <p className="flex items-start gap-2">
          <IconeAlerta className="mt-0.5 size-4 shrink-0 text-critico" />
          {estado.mensagem}
        </p>
        <button
          type="button"
          onClick={consultar}
          className="mt-2 text-sm font-medium text-turquesa hover:underline"
        >
          Tentar de novo
        </button>
      </div>
    );
  }

  const { parcelas, avisos } = estado.dados;
  return (
    <div className="rounded-xl border border-linha">
      <div className="flex items-center justify-between gap-3 border-b border-linha px-4 py-2.5">
        <p className="text-sm font-medium text-tinta">
          Parcelas em aberto <span className="font-normal text-suave">({parcelas.length})</span>
        </p>
        <button
          type="button"
          onClick={consultar}
          className="text-xs font-medium text-turquesa hover:underline"
        >
          Consultar de novo
        </button>
      </div>
      {avisos.length > 0 && (
        <p className="border-b border-linha bg-alerta-suave px-4 py-2 text-xs text-alerta-texto">
          {avisos.join(" ")}
        </p>
      )}
      {parcelas.length === 0 ? (
        <p className="px-4 py-4 text-sm text-suave">Nenhuma parcela disponível para emissão.</p>
      ) : (
        <ul className="divide-y divide-grade">
          {parcelas.map((p) => (
            <li key={p.mes} className="px-4 py-2.5">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <p className="text-sm text-tinta">
                    {mesLongo(p.mes)}
                    {p.mes < mesAtual && (
                      <span className="ml-2 rounded-full bg-critico-suave px-2 py-0.5 text-xs font-medium text-critico">
                        vencida
                      </span>
                    )}
                  </p>
                  <p className="text-xs text-suave tabular-nums">{reais(p.valor)}</p>
                </div>
                <button
                  type="button"
                  onClick={() => baixar(p.mes)}
                  disabled={baixando !== null}
                  className="shrink-0 rounded-full border border-turquesa px-3.5 py-1.5 text-sm font-medium text-turquesa transition-colors hover:bg-turquesa hover:text-white disabled:opacity-50"
                >
                  {baixando === p.mes ? "Emitindo…" : "Baixar guia"}
                </button>
              </div>
              {erroGuia?.mes === p.mes && (
                <p className="mt-1.5 text-xs text-critico">{erroGuia.mensagem}</p>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
