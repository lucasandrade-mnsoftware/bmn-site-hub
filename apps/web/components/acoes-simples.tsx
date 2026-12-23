"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

import type { RespostaErroIntegra } from "@/lib/tipos";

async function mensagemDeErro(resposta: Response): Promise<string> {
  const corpo = (await resposta.json().catch(() => null)) as RespostaErroIntegra | null;
  return corpo?.erro ?? `Falha ao falar com a API (HTTP ${resposta.status}).`;
}

/** Mesmo tamanho para todo botão do mês (alinhados em qualquer mês). */
const BOTAO =
  "inline-flex h-8 min-w-24 items-center justify-center rounded-full px-3.5 text-xs font-medium transition-colors disabled:opacity-60";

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
  const router = useRouter();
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
  // Extratos: um por DAS; com vários, uma escolha só (não uma fileira de botões).
  const extratos: Pedido[] = das.map((numero) => ({
    chave: `extrato-${numero}`,
    rotulo: `DAS …${numero.slice(-4)}`,
    caminho: `${base}/extrato`,
    corpo: { numeroDas: numero },
    arquivo: `extrato-das-${numero}.pdf`,
  }));
  if (pedidos.length === 0 && extratos.length === 0) return null;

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
        // A resposta pode ter mudado o mês (ex.: E0139 marca "sem valor devido").
        router.refresh();
        return;
      }
      const url = URL.createObjectURL(await r.blob());
      const link = document.createElement("a");
      link.href = url;
      link.download = p.arquivo;
      link.click();
      // Dá tempo ao navegador de começar o download antes de liberar a memória.
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
      // Baixar a declaração pode marcar o mês como sem valor devido.
      router.refresh();
    } catch {
      setErro("Sem conexão com o painel.");
    } finally {
      setBaixando(null);
    }
  }

  return (
    <div>
      <div className="flex flex-wrap justify-end gap-2">
        {pedidos.map((p) => (
          <button
            key={p.chave}
            type="button"
            disabled={baixando !== null}
            onClick={() => baixar(p)}
            className={`${BOTAO} ${
              p.chave === "das"
                ? "bg-turquesa text-white hover:bg-oceano-claro"
                : "border border-linha text-tinta hover:border-turquesa hover:text-turquesa"
            }`}
          >
            {baixando === p.chave ? "Baixando…" : p.rotulo}
          </button>
        ))}
        {extratos.length === 1 && extratos[0] && (
          <button
            type="button"
            disabled={baixando !== null}
            onClick={() => baixar(extratos[0] as Pedido)}
            className={`${BOTAO} border border-linha text-tinta hover:border-turquesa hover:text-turquesa`}
          >
            {baixando?.startsWith("extrato") ? "Baixando…" : "Extrato"}
          </button>
        )}
        {extratos.length > 1 && (
          <select
            aria-label="Extrato do DAS"
            value=""
            disabled={baixando !== null}
            onChange={(e) => {
              const p = extratos.find((x) => x.chave === e.target.value);
              if (p) baixar(p);
            }}
            className={`${BOTAO} cursor-pointer appearance-none border border-linha bg-(--color-superficie) text-center text-tinta hover:border-turquesa`}
          >
            <option value="">
              {baixando?.startsWith("extrato") ? "Baixando…" : `Extratos (${extratos.length}) ▾`}
            </option>
            {extratos.map((p) => (
              <option key={p.chave} value={p.chave}>
                {p.rotulo}
              </option>
            ))}
          </select>
        )}
      </div>
      {erro && (
        <p role="alert" className="mt-2 text-xs text-critico">
          {erro}
        </p>
      )}
    </div>
  );
}
