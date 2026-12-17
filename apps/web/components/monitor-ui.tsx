/**
 * Peças visuais do fluxo MonitorHub, usadas no Dashboard e nas abas de processo:
 * cores por situação, rosca, barra empilhada e cartão-padrão. Tudo pelos tokens do tema.
 */
import type { ReactNode } from "react";

import type { EstadoProcesso } from "@/lib/painel-cliente";

export const COR_ESTADO: Record<EstadoProcesso, string> = {
  em_dia: "#2fbf8f",
  pendente: "#e3b341",
  atencao: "#e5534b",
  sem_dados: "#7b8ea0",
};

export const ROTULO_ESTADO: Record<EstadoProcesso, string> = {
  em_dia: "Em dia",
  pendente: "Pendentes",
  atencao: "Atenção",
  sem_dados: "Sem dados",
};

export const DICA_ESTADO: Record<EstadoProcesso, string> = {
  em_dia: "Nada vencido nem pendente.",
  pendente: "Dentro do prazo ou aguardando consulta.",
  atencao: "Vencido, sem declaração, em malha ou com débito.",
  sem_dados: "Ainda não consultado.",
};

export const ORDEM_ESTADO: EstadoProcesso[] = ["em_dia", "pendente", "atencao", "sem_dados"];

/** Cartão-padrão das telas (superfície do tema). */
export function Bloco({
  titulo,
  descricao,
  acao,
  className = "",
  children,
}: {
  titulo?: ReactNode;
  descricao?: ReactNode;
  acao?: ReactNode;
  className?: string;
  children: ReactNode;
}) {
  return (
    <section
      className={`min-w-0 rounded-2xl bg-(--color-superficie) p-5 ring-1 ring-linha sm:p-6 ${className}`}
    >
      {(titulo || acao) && (
        <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            {titulo && <h2 className="text-lg font-semibold text-tinta">{titulo}</h2>}
            {descricao && <p className="mt-0.5 text-sm text-suave">{descricao}</p>}
          </div>
          {acao}
        </div>
      )}
      {children}
    </section>
  );
}

/** Rosca por situação com o total no meio. */
export function Rosca({
  contagem,
  legenda,
}: {
  contagem: Record<EstadoProcesso, number>;
  legenda: string;
}) {
  const total = ORDEM_ESTADO.reduce((t, e) => t + contagem[e], 0);
  const r = 52;
  const circ = 2 * Math.PI * r;
  let acumulado = 0;
  return (
    <div className="relative mx-auto size-48">
      <svg viewBox="0 0 140 140" className="size-full -rotate-90" role="img" aria-label={legenda}>
        <circle cx="70" cy="70" r={r} fill="none" stroke="var(--color-grade)" strokeWidth="18" />
        {ORDEM_ESTADO.filter((e) => contagem[e] > 0).map((e) => {
          const tamanho = (contagem[e] / Math.max(total, 1)) * circ;
          const inicio = acumulado;
          acumulado += tamanho;
          return (
            <circle
              key={e}
              cx="70"
              cy="70"
              r={r}
              fill="none"
              stroke={COR_ESTADO[e]}
              strokeWidth="18"
              strokeDasharray={`${Math.max(tamanho - 1.5, 0)} ${circ}`}
              strokeDashoffset={-inicio}
            />
          );
        })}
      </svg>
      <div className="absolute inset-0 grid place-content-center text-center">
        <span className="text-3xl font-bold text-tinta tabular-nums">{total}</span>
        <span className="text-xs text-suave">{legenda}</span>
      </div>
    </div>
  );
}

/** Legenda da rosca: barrinha colorida, rótulo e número. */
export function LegendaEstados({ contagem }: { contagem: Record<EstadoProcesso, number> }) {
  return (
    <ul className="divide-y divide-linha">
      {ORDEM_ESTADO.map((e) => (
        <li key={e} className="flex items-center gap-3 py-2.5" title={DICA_ESTADO[e]}>
          <span className="h-6 w-1 rounded-full" style={{ background: COR_ESTADO[e] }} />
          <span className="flex-1 text-sm font-medium text-tinta">{ROTULO_ESTADO[e]}</span>
          <span className="text-sm font-semibold text-tinta tabular-nums">{contagem[e]}</span>
        </li>
      ))}
    </ul>
  );
}

/** Barra empilhada por situação (largura proporcional a `maximo`). */
export function BarraEstados({
  contagem,
  maximo,
}: {
  contagem: Record<EstadoProcesso, number>;
  maximo: number;
}) {
  const total = ORDEM_ESTADO.reduce((t, e) => t + contagem[e], 0);
  if (total === 0) return <div className="h-7 rounded-md border border-dashed border-linha" />;
  return (
    <div
      className="flex h-7 overflow-hidden rounded-md"
      style={{ width: `${Math.max((total / Math.max(maximo, 1)) * 100, 6)}%` }}
      title={ORDEM_ESTADO.map((e) => `${ROTULO_ESTADO[e]}: ${contagem[e]}`).join(" · ")}
    >
      {ORDEM_ESTADO.map((e) =>
        contagem[e] > 0 ? (
          <span key={e} style={{ flexGrow: contagem[e], background: COR_ESTADO[e] }} />
        ) : null,
      )}
    </div>
  );
}

/** Etiqueta pequena colorida pela situação. */
export function Etiqueta({ estado, children }: { estado: EstadoProcesso; children: ReactNode }) {
  const cor = COR_ESTADO[estado];
  return (
    <span
      className="inline-block rounded-md px-1.5 py-0.5 text-[0.7rem] font-semibold"
      style={{
        background: `${cor}22`,
        color: `color-mix(in srgb, ${cor} 72%, var(--color-tinta))`,
      }}
    >
      {children}
    </span>
  );
}
