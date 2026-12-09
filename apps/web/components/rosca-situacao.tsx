"use client";

import type { SituacaoPagamentoSimples } from "@zen/shared";
import { type ReactNode, useState } from "react";

import { IconeAlerta, IconeOk, IconeProibido, IconeRelogio } from "./icones";

/**
 * Cores de status (reservadas, sempre com ícone + rótulo). Ordem fixa e validada com o
 * validador de paleta (5 cores; todos os pares passam; o âmbar tem contraste baixo
 * sozinho, por isso cada fatia tem rótulo e contagem visíveis na legenda).
 */
const SITUACOES: {
  chave: SituacaoPagamentoSimples;
  rotulo: string;
  dica: string;
  cor: string;
  icone: ReactNode;
}[] = [
  {
    chave: "pago",
    rotulo: "Pago",
    dica: "Declarado e com DAS pago",
    cor: "#12856b",
    icone: <IconeOk className="size-5 text-ok" />,
  },
  {
    chave: "pendente",
    rotulo: "Pendente",
    dica: "Ainda no prazo (dia 20 ou o dia útil seguinte)",
    cor: "#f29a1f",
    icone: <IconeRelogio className="size-5 text-alerta-texto" />,
  },
  {
    chave: "das-vencido",
    rotulo: "DAS vencido",
    dica: "Declarado, prazo vencido e sem DAS pago",
    cor: "#b42318",
    icone: <IconeAlerta className="size-5 text-critico" />,
  },
  {
    chave: "sem-declaracao",
    rotulo: "Sem declaração",
    dica: "Prazo vencido e o PGDAS-D não foi transmitido",
    cor: "#1e4f9c",
    icone: <IconeProibido className="size-5 text-[#1e4f9c]" />,
  },
  {
    chave: "malha",
    rotulo: "Em malha",
    dica: "Declaração retida em malha",
    cor: "#7048e8",
    icone: <IconeAlerta className="size-5 text-[#7048e8]" />,
  },
];

const R = 46;
const C = 2 * Math.PI * R;
const VAO = 2.2; // espaço entre fatias, na cor da superfície

/** Rosca de situação dos meses do ano + legenda com contagem (a legenda é a "tabela"). */
export function RoscaSituacao({
  contagem,
  ano,
}: {
  contagem: Record<SituacaoPagamentoSimples, number>;
  ano: number;
}) {
  const [ativo, setAtivo] = useState<SituacaoPagamentoSimples | null>(null);
  const total = SITUACOES.reduce((t, s) => t + contagem[s.chave], 0);
  const visiveis = SITUACOES.filter((s) => contagem[s.chave] > 0);

  // Início de cada fatia = soma das anteriores (sem reatribuir variável no render).
  const fatias = visiveis.map((s, i) => {
    const antes = visiveis.slice(0, i).reduce((t, a) => t + contagem[a.chave], 0);
    const fracao = contagem[s.chave] / total;
    const comprimento = Math.max(0, fracao * C - (visiveis.length > 1 ? VAO : 0));
    return { ...s, comprimento, inicio: (antes / total) * C };
  });

  const resumo = SITUACOES.map((s) => `${s.rotulo}: ${contagem[s.chave]}`).join(", ");

  return (
    // Container query: lado a lado só quando o cartão é largo; estreito, a rosca vai em cima.
    <div className="@container">
      <div className="flex flex-col items-center gap-6 @lg:flex-row">
        <div className="relative size-44 shrink-0">
          <svg
            viewBox="0 0 120 120"
            className="size-full -rotate-90"
            role="img"
            aria-label={`Meses de ${ano}: ${resumo}`}
          >
            <circle cx="60" cy="60" r={R} fill="none" stroke="#eef1f5" strokeWidth="14" />
            {fatias.map((f) => (
              <circle
                key={f.chave}
                cx="60"
                cy="60"
                r={R}
                fill="none"
                stroke={f.cor}
                strokeWidth={ativo === f.chave ? 17 : 14}
                strokeDasharray={`${f.comprimento} ${C - f.comprimento}`}
                strokeDashoffset={-f.inicio}
                opacity={ativo && ativo !== f.chave ? 0.35 : 1}
                className="transition-all"
                onMouseEnter={() => setAtivo(f.chave)}
                onMouseLeave={() => setAtivo(null)}
              />
            ))}
          </svg>
          <div className="pointer-events-none absolute inset-0 grid place-content-center text-center">
            {ativo ? (
              <>
                <span className="text-3xl font-bold text-tinta">{contagem[ativo]}</span>
                <span className="text-xs text-suave">
                  {SITUACOES.find((s) => s.chave === ativo)?.rotulo.toLowerCase()}
                </span>
              </>
            ) : (
              <>
                <span className="text-3xl font-bold text-tinta">{total}</span>
                <span className="text-xs text-suave">{total === 1 ? "mês" : "meses"}</span>
              </>
            )}
          </div>
        </div>

        <ul className="w-full min-w-0 divide-y divide-grade">
          {SITUACOES.map((s) => (
            <li
              key={s.chave}
              onMouseEnter={() => setAtivo(s.chave)}
              onMouseLeave={() => setAtivo(null)}
              className={`flex items-center gap-3 rounded-lg px-2 py-2.5 transition-colors ${
                ativo === s.chave ? "bg-papel" : ""
              }`}
            >
              <span className="size-2.5 shrink-0 rounded-full" style={{ background: s.cor }} />
              {s.icone}
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-medium text-tinta">{s.rotulo}</span>
                <span className="block text-xs leading-snug text-apagado">{s.dica}</span>
              </span>
              <span className="text-lg font-semibold text-tinta tabular-nums">
                {contagem[s.chave]}
              </span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
