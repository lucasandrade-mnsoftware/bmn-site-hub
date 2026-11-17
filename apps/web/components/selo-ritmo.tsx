/** Selo de pagamentos de um parcelamento ativo: em dia, atrasado, sem pagamento... */
import type { ReactNode } from "react";

import { mesesEntre, type RitmoParcelamento, ritmoParcelamento } from "@/lib/regras";
import type { ParcelamentoResumo } from "@/lib/tipos";
import { IconeAlerta, IconeOk, IconeProibido, IconeRelogio } from "./icones";

const RITMO: Record<RitmoParcelamento, { classe: string; icone: ReactNode }> = {
  "em-dia": { classe: "bg-ok-suave", icone: <IconeOk className="size-3.5 text-ok" /> },
  atrasado: {
    classe: "bg-critico-suave",
    icone: <IconeAlerta className="size-3.5 text-critico" />,
  },
  "sem-pagamento": {
    classe: "bg-alerta-suave",
    icone: <IconeRelogio className="size-3.5 text-alerta" />,
  },
  "sem-detalhe": { classe: "bg-papel", icone: <IconeProibido className="size-3.5 text-apagado" /> },
};

function texto(p: ParcelamentoResumo, ritmo: RitmoParcelamento, mesAtual: string): string {
  if (ritmo === "sem-detalhe") return "Sem detalhe";
  if (ritmo === "sem-pagamento") return "Nenhuma parcela paga";
  if (ritmo === "em-dia") return "Em dia";
  return `${mesesEntre(p.ultimaParcelaPaga ?? mesAtual, mesAtual)} meses sem pagar`;
}

/** Ícone + texto (nunca só a cor). `mesAtual` em AAAA-MM. */
export function SeloRitmo({
  parcelamento,
  mesAtual,
}: {
  parcelamento: ParcelamentoResumo;
  mesAtual: string;
}) {
  const ritmo = ritmoParcelamento(parcelamento, mesAtual);
  return (
    <span
      className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-medium text-tinta ${RITMO[ritmo].classe}`}
    >
      {RITMO[ritmo].icone}
      {texto(parcelamento, ritmo, mesAtual)}
    </span>
  );
}
