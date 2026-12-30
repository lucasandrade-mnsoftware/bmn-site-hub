import type { GuiaResumo } from "@zen/shared";

import { dataLocal } from "@/lib/formatar";

/** Marquinha de guia mandada pelo WhatsApp (ao cliente ou ao número de ensaio). */
export function SeloEnviada({ g }: { g: Pick<GuiaResumo, "enviadaEm" | "enviadaModo"> }) {
  if (!g.enviadaEm) return null;
  const ensaio = g.enviadaModo === "ensaio";
  return (
    <span
      title={`Enviada${ensaio ? " ao número de ensaio" : " ao cliente"} em ${dataLocal(g.enviadaEm)}`}
      className="ml-2 inline-flex items-center gap-1 rounded-full bg-ok-suave px-2 py-0.5 text-xs font-semibold text-ok"
    >
      ✓ {ensaio ? "Ensaio" : "Enviada"}
    </span>
  );
}
