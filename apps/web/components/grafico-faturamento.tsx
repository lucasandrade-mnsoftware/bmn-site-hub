"use client";

import { useState } from "react";

import { mesCurto, mesLongo, reais, reaisCompacto } from "@/lib/formatar";
import type { FaturamentoNotasMes } from "@/lib/tipos";

const ALTURA = 300;
const LINHAS_GRADE = 4;

type Fonte = "notas" | "recolhimento";

/** Teto redondo divisível pelas linhas de grade (mesma regra do gráfico de notas). */
function tetoRedondo(valor: number): number {
  if (valor <= 0) return 1;
  const potencia = 10 ** Math.floor(Math.log10(valor));
  const passo = [1.2, 1.6, 2, 2.4, 3.2, 4, 6, 8, 10].find((p) => p * potencia >= valor) ?? 10;
  return passo * potencia;
}

/**
 * Faturamento dos últimos 12 meses. Hoje só pelas notas de saída; a receita declarada no
 * PGDAS-D entra como segunda fonte quando o painel ler o extrato (opção já no lugar).
 * Uma série: sem legenda (o título diz o que é), rótulo direto só no maior mês, dica ao
 * passar o mouse/focar e tabela acessível.
 */
export function GraficoFaturamento({
  meses: notas,
  recolhimento = [],
}: {
  meses: FaturamentoNotasMes[];
  /** DAS pagos por mês (PAGTOWEB), alinhado com `meses`. */
  recolhimento?: { mes: string; valor: number }[];
}) {
  const [fonte, setFonte] = useState<Fonte>("notas");
  const [ativo, setAtivo] = useState<number | null>(null);
  const pago = new Map(recolhimento.map((r) => [r.mes, r.valor]));
  // Recolhimento usa o mesmo desenho: o total do mês vira o DAS pago.
  const meses =
    fonte === "notas" ? notas : notas.map((m) => ({ ...m, total: pago.get(m.mes) ?? 0 }));
  const teto = tetoRedondo(Math.max(0, ...meses.map((m) => m.total)));
  const altura = (v: number) => (v > 0 ? Math.max(3, (v / teto) * ALTURA) : 0);
  const total12 = meses.reduce((t, m) => t + m.total, 0);
  const maior = meses.reduce((a, m, i) => (m.total > (meses[a]?.total ?? 0) ? i : a), 0);

  return (
    <figure>
      <div className="mb-10 flex flex-wrap items-center justify-between gap-3">
        <div
          role="group"
          aria-label="Fonte do faturamento"
          className="flex rounded-full bg-papel p-1"
        >
          <button
            type="button"
            aria-pressed={fonte === "notas"}
            onClick={() => setFonte("notas")}
            className={`rounded-full px-3.5 py-1.5 text-sm font-medium transition-colors ${
              fonte === "notas" ? "bg-(--color-superficie) text-tinta shadow-sm" : "text-suave"
            }`}
          >
            Notas fiscais
          </button>
          <button
            type="button"
            aria-pressed={fonte === "recolhimento"}
            onClick={() => setFonte("recolhimento")}
            className={`rounded-full px-3.5 py-1.5 text-sm font-medium transition-colors ${
              fonte === "recolhimento"
                ? "bg-(--color-superficie) text-tinta shadow-sm"
                : "text-suave"
            }`}
          >
            Recolhimento (DAS)
          </button>
        </div>
        <p className="text-sm text-suave">
          12 meses: <span className="font-semibold text-tinta">{reais(total12)}</span>
        </p>
      </div>

      {total12 === 0 ? (
        <p className="py-12 text-center text-sm text-suave">
          {fonte === "notas"
            ? "Nenhuma nota de saída nesses 12 meses. Traga as notas do Zen com o sync:notas."
            : "Nenhum DAS pago nesses 12 meses no banco. Os pagamentos vêm na sincronização (consulta de pagamentos da Receita)."}
        </p>
      ) : (
        <div className="flex gap-3">
          <div
            className="relative w-14 shrink-0 text-right text-xs text-apagado tabular-nums"
            style={{ height: ALTURA }}
            aria-hidden="true"
          >
            {Array.from({ length: LINHAS_GRADE + 1 }, (_, i) => (
              <span
                key={i}
                className="absolute right-0 -translate-y-1/2"
                style={{ bottom: (i / LINHAS_GRADE) * ALTURA }}
              >
                {reaisCompacto((teto / LINHAS_GRADE) * i)}
              </span>
            ))}
          </div>

          <div className="relative min-w-0 flex-1">
            <div className="relative" style={{ height: ALTURA }} aria-hidden="true">
              {Array.from({ length: LINHAS_GRADE + 1 }, (_, i) => (
                <div
                  key={i}
                  className={`absolute inset-x-0 border-t ${i === 0 ? "border-linha" : "border-grade"}`}
                  style={{ bottom: (i / LINHAS_GRADE) * ALTURA }}
                />
              ))}
            </div>

            <div className="absolute inset-x-0 top-0 flex" style={{ height: ALTURA }}>
              {meses.map((m, i) => (
                <div
                  key={m.mes}
                  role="img"
                  tabIndex={0}
                  aria-label={
                    fonte === "notas"
                      ? `${mesLongo(m.mes)}: ${reais(m.total)} em ${m.quantidade} notas`
                      : `${mesLongo(m.mes)}: ${reais(m.total)} de DAS pago`
                  }
                  onMouseEnter={() => setAtivo(i)}
                  onMouseLeave={() => setAtivo(null)}
                  onFocus={() => setAtivo(i)}
                  onBlur={() => setAtivo(null)}
                  className={`relative flex flex-1 items-end justify-center rounded-t-lg outline-none focus-visible:ring-2 focus-visible:ring-turquesa ${
                    ativo === i ? "bg-grade/70" : ""
                  }`}
                >
                  <div
                    className="w-5 rounded-t-[4px] bg-serie-saida"
                    style={{ height: altura(m.total) }}
                  />
                  {i === maior && ativo === null && m.total > 0 && (
                    <span
                      className="pointer-events-none absolute whitespace-nowrap text-xs font-medium text-tinta tabular-nums"
                      style={{ bottom: altura(m.total) + 6 }}
                    >
                      {reaisCompacto(m.total)}
                    </span>
                  )}
                  {ativo === i && fonte === "recolhimento" && (
                    <div className="pointer-events-none absolute bottom-full z-10 mb-2 w-max rounded-xl border border-linha bg-(--color-superficie) px-3 py-2 text-xs shadow-md">
                      <p className="font-semibold text-tinta">{mesLongo(m.mes)}</p>
                      <p className="flex gap-3 text-suave">
                        DAS pago
                        <span className="ml-auto font-medium text-tinta tabular-nums">
                          {reais(m.total)}
                        </span>
                      </p>
                    </div>
                  )}
                  {ativo === i && fonte === "notas" && (
                    <div className="pointer-events-none absolute bottom-full z-10 mb-2 w-max rounded-xl border border-linha bg-(--color-superficie) px-3 py-2 text-xs shadow-md">
                      <p className="mb-1 font-semibold text-tinta">{mesLongo(m.mes)}</p>
                      {(
                        [
                          ["NF-e de saída", m.nfe],
                          ["NFC-e", m.nfce],
                          ["NFS-e prestadas", m.nfse],
                        ] as const
                      ).map(([rotulo, valor]) => (
                        <p key={rotulo} className="flex gap-3 text-suave">
                          {rotulo}
                          <span className="ml-auto font-medium text-tinta tabular-nums">
                            {reais(valor)}
                          </span>
                        </p>
                      ))}
                      <p className="mt-1 flex gap-3 border-t border-grade pt-1 font-semibold text-tinta">
                        Total
                        <span className="ml-auto tabular-nums">{reais(m.total)}</span>
                      </p>
                      <p className="mt-1 text-apagado">{m.quantidade} notas</p>
                    </div>
                  )}
                </div>
              ))}
            </div>

            <div className="mt-2 flex text-xs text-suave" aria-hidden="true">
              {meses.map((m) => (
                <span key={m.mes} className="flex-1 text-center">
                  {mesCurto(m.mes)}
                </span>
              ))}
            </div>
          </div>
        </div>
      )}

      <figcaption className="mt-4 text-xs text-apagado">
        {fonte === "notas"
          ? "Soma das notas de saída no Zen (NF-e, NFC-e e NFS-e prestadas, sem canceladas). Não desconta devoluções: é para conferir com o declarado, não substitui o PGDAS-D."
          : "DAS pagos, pelo mês de apuração, da consulta de pagamentos da Receita (PAGTOWEB). Inclui multa e juros quando pago em atraso."}
      </figcaption>

      <details className={`mt-3 text-sm ${fonte === "notas" ? "" : "hidden"}`}>
        <summary className="cursor-pointer text-suave hover:text-turquesa">Ver como tabela</summary>
        <table className="mt-3 w-full text-left tabular-nums">
          <thead className="text-xs text-suave">
            <tr>
              <th scope="col" className="py-1 font-medium">
                Mês
              </th>
              <th scope="col" className="py-1 text-right font-medium">
                NF-e
              </th>
              <th scope="col" className="py-1 text-right font-medium">
                NFC-e
              </th>
              <th scope="col" className="py-1 text-right font-medium">
                NFS-e
              </th>
              <th scope="col" className="py-1 text-right font-medium">
                Total
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-grade">
            {meses.map((m) => (
              <tr key={m.mes}>
                <th scope="row" className="py-1.5 font-normal">
                  {mesLongo(m.mes)}
                </th>
                <td className="py-1.5 text-right">{reais(m.nfe)}</td>
                <td className="py-1.5 text-right">{reais(m.nfce)}</td>
                <td className="py-1.5 text-right">{reais(m.nfse)}</td>
                <td className="py-1.5 text-right font-medium">{reais(m.total)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </figure>
  );
}
