"use client";

import { type ReactNode, useState } from "react";

/** Alterna entre dois gráficos já desenhados no servidor (Faturamento | Recolhimento). */
export function AlternarGrafico({
  faturamento,
  recolhimento,
}: {
  faturamento: ReactNode;
  recolhimento: ReactNode;
}) {
  const [qual, setQual] = useState<"faturamento" | "recolhimento">("faturamento");
  return (
    <div>
      <div
        role="group"
        aria-label="Gráfico"
        className="mt-4 flex w-fit rounded-full p-1 ring-1 ring-(--p-borda) text-xs"
      >
        {(["faturamento", "recolhimento"] as const).map((k) => (
          <button
            key={k}
            type="button"
            aria-pressed={qual === k}
            onClick={() => setQual(k)}
            className={`rounded-full px-3 py-1 font-medium transition-colors ${
              qual === k ? "bg-[#139a9e] text-white" : "text-(--p-suave) hover:text-(--p-texto)"
            }`}
          >
            {k === "faturamento" ? "Faturamento" : "Recolhimento (DAS)"}
          </button>
        ))}
      </div>
      {qual === "faturamento" ? faturamento : recolhimento}
    </div>
  );
}
