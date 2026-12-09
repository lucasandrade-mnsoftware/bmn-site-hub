"use client";

import { useState } from "react";

import type { RespostaErroIntegra } from "@/lib/tipos";

async function mensagemDeErro(resposta: Response): Promise<string> {
  const corpo = (await resposta.json().catch(() => null)) as RespostaErroIntegra | null;
  return corpo?.erro ?? `Falha ao falar com a API (HTTP ${resposta.status}).`;
}

type Pedido = { chave: string; rotulo: string; caminho: string; corpo: object; arquivo: string };

/**
 * Botões de PDF de um mês do Simples (DAS, declaração, recibo, extratos). Cada clique é
 * uma consulta ou emissão cobrada no Integra Contador, feita na hora.
 */
export function AcoesMesSimples({
  cnpj,
  periodo,
  declarada,
  das,
}: {
  cnpj: string;
  /** AAAA-MM */
  periodo: string;
  declarada: boolean;
  /** Números dos DAS do mês (para o extrato). */
  das: string[];
}) {
  const [baixando, setBaixando] = useState<string | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const base = `/simples/${encodeURIComponent(cnpj)}`;

  const pedidos: Pedido[] = [];
  if (declarada) {
    pedidos.push(
      {
        chave: "das",
        rotulo: "Gerar DAS",
        caminho: `${base}/das`,
        corpo: { periodo },
        arquivo: `das-simples-${cnpj}-${periodo}.pdf`,
      },
      {
        chave: "declaracao",
        rotulo: "Declaração",
        caminho: `${base}/declaracao`,
        corpo: { periodo, documento: "declaracao" },
        arquivo: `pgdasd-declaracao-${cnpj}-${periodo}.pdf`,
      },
      {
        chave: "recibo",
        rotulo: "Recibo",
        caminho: `${base}/declaracao`,
        corpo: { periodo, documento: "recibo" },
        arquivo: `pgdasd-recibo-${cnpj}-${periodo}.pdf`,
      },
    );
  }
  for (const numero of das) {
    pedidos.push({
      chave: `extrato-${numero}`,
      rotulo: das.length > 1 ? `Extrato …${numero.slice(-4)}` : "Extrato do DAS",
      caminho: `${base}/extrato`,
      corpo: { numeroDas: numero },
      arquivo: `extrato-das-${numero}.pdf`,
    });
  }
  if (pedidos.length === 0) return null;

  async function baixar(p: Pedido) {
    setBaixando(p.chave);
    setErro(null);
    try {
      const r = await fetch(p.caminho, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(p.corpo),
      });
      if (!r.ok) {
        setErro(await mensagemDeErro(r));
        return;
      }
      const url = URL.createObjectURL(await r.blob());
      const link = document.createElement("a");
      link.href = url;
      link.download = p.arquivo;
      link.click();
      // Dá tempo ao navegador de começar o download antes de liberar a memória.
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
    } catch {
      setErro("Sem conexão com o painel.");
    } finally {
      setBaixando(null);
    }
  }

  return (
    <div>
      <div className="flex flex-wrap gap-2">
        {pedidos.map((p) => (
          <button
            key={p.chave}
            type="button"
            disabled={baixando !== null}
            onClick={() => baixar(p)}
            className={`rounded-full px-3.5 py-1.5 text-xs font-medium transition-colors disabled:opacity-60 ${
              p.chave === "das"
                ? "bg-turquesa text-white hover:bg-oceano-claro"
                : "border border-linha text-tinta hover:border-turquesa hover:text-turquesa"
            }`}
          >
            {baixando === p.chave ? "Baixando…" : p.rotulo}
          </button>
        ))}
      </div>
      {erro && (
        <p role="alert" className="mt-2 text-xs text-critico">
          {erro}
        </p>
      )}
    </div>
  );
}
