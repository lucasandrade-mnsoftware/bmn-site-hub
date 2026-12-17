"use client";

import { useState } from "react";

import { mesCurto, mesLongo, reais, reaisCompacto } from "@/lib/formatar";
import type { TotalMes } from "@/lib/regras";

const ALTURA = 240; // px da área de plotagem
const LINHAS_GRADE = 4;

const SERIES = [
  { chave: "entradas", rotulo: "Entradas", cor: "bg-serie-entrada" },
  { chave: "saidas", rotulo: "Saídas", cor: "bg-serie-saida" },
] as const;

/**
 * Arredonda o máximo para cima até um valor redondo e divisível pelas 4 linhas de grade
 * (1,2 · 1,6 · 2 · 2,4 · 3,2 · 4 · 6 · 8 · 10 × 10ⁿ), sem deixar sobra grande no topo.
 */
function tetoRedondo(valor: number): number {
  if (valor <= 0) return 1;
  const potencia = 10 ** Math.floor(Math.log10(valor));
  const passo = [1.2, 1.6, 2, 2.4, 3.2, 4, 6, 8, 10].find((p) => p * potencia >= valor) ?? 10;
  return passo * potencia;
}

/**
 * Colunas agrupadas de valor por mês: entradas × saídas.
 * Uma escala só (eixo y em R$), barras de até 20px com topo arredondado, legenda,
 * rótulo direto só no último mês, dica ao passar o mouse ou focar, e tabela acessível.
 */
export function GraficoNotas({ meses }: { meses: TotalMes[] }) {
  const [ativo, setAtivo] = useState<number | null>(null);
  const teto = tetoRedondo(Math.max(...meses.flatMap((m) => [m.entradas, m.saidas])));
  const altura = (valor: number) => Math.max(2, (valor / teto) * ALTURA);
  const ultimo = meses.at(-1);

  return (
    <figure>
      {/* Legenda com o valor do último mês ao lado de cada série (rótulo direto sem
          disputar espaço com barras de 20px). */}
      <ul className="mb-7 flex flex-wrap gap-x-6 gap-y-2 text-sm text-suave" aria-label="Legenda">
        {SERIES.map((s) => (
          <li key={s.chave} className="flex items-center gap-2">
            <span className={`size-3 rounded-sm ${s.cor}`} aria-hidden="true" />
            {s.rotulo}
            {ultimo && (
              <span className="font-medium text-tinta tabular-nums">
                {reaisCompacto(ultimo[s.chave])}
                <span className="font-normal text-apagado"> em {mesCurto(ultimo.mes)}</span>
              </span>
            )}
          </li>
        ))}
      </ul>

      <div className="flex gap-3">
        {/* Eixo y */}
        <div
          className="relative w-16 shrink-0 text-right text-xs text-apagado tabular-nums"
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

        {/* Área de plotagem */}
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
                aria-label={`${mesLongo(m.mes)}: entradas ${reais(m.entradas)}, saídas ${reais(m.saidas)}`}
                onMouseEnter={() => setAtivo(i)}
                onMouseLeave={() => setAtivo(null)}
                onFocus={() => setAtivo(i)}
                onBlur={() => setAtivo(null)}
                className={`relative flex flex-1 items-end justify-center gap-0.5 rounded-t-lg outline-none focus-visible:ring-2 focus-visible:ring-turquesa ${
                  ativo === i ? "bg-grade/70" : ""
                }`}
              >
                {SERIES.map((s) => (
                  <div
                    key={s.chave}
                    className={`w-5 rounded-t-[4px] ${s.cor}`}
                    style={{ height: altura(m[s.chave]) }}
                  />
                ))}

                {ativo === i && (
                  <div className="pointer-events-none absolute bottom-full z-10 mb-2 w-max rounded-xl border border-linha bg-(--color-superficie) px-3 py-2 text-xs shadow-md">
                    <p className="mb-1 font-semibold text-tinta">{mesLongo(m.mes)}</p>
                    {SERIES.map((s) => (
                      <p key={s.chave} className="flex items-center gap-2 text-suave">
                        <span className={`size-2.5 rounded-sm ${s.cor}`} aria-hidden="true" />
                        {s.rotulo}
                        <span className="ml-auto pl-3 font-medium text-tinta tabular-nums">
                          {reais(m[s.chave])}
                        </span>
                      </p>
                    ))}
                    <p className="mt-1 text-apagado">{m.quantidade} documentos</p>
                  </div>
                )}
              </div>
            ))}
          </div>

          {/* Eixo x */}
          <div className="mt-2 flex text-xs text-suave" aria-hidden="true">
            {meses.map((m) => (
              <span key={m.mes} className="flex-1 text-center">
                {mesCurto(m.mes)}
              </span>
            ))}
          </div>
        </div>
      </div>

      <details className="mt-4 text-sm">
        <summary className="cursor-pointer text-suave hover:text-turquesa">Ver como tabela</summary>
        <table className="mt-3 w-full text-left tabular-nums">
          <thead className="text-xs text-suave">
            <tr>
              <th scope="col" className="py-1 font-medium">
                Mês
              </th>
              <th scope="col" className="py-1 text-right font-medium">
                Entradas
              </th>
              <th scope="col" className="py-1 text-right font-medium">
                Saídas
              </th>
              <th scope="col" className="py-1 text-right font-medium">
                Documentos
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-grade">
            {meses.map((m) => (
              <tr key={m.mes}>
                <th scope="row" className="py-1.5 font-normal">
                  {mesLongo(m.mes)}
                </th>
                <td className="py-1.5 text-right">{reais(m.entradas)}</td>
                <td className="py-1.5 text-right">{reais(m.saidas)}</td>
                <td className="py-1.5 text-right">{m.quantidade}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </figure>
  );
}
