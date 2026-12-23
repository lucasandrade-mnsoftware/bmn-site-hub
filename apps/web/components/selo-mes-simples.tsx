/** Estado de um mês do Simples: ícone + rótulo (nunca só a cor). */
import type { EstadoMesSimples } from "@zen/shared";
import type { ReactNode } from "react";

import { IconeAlerta, IconeOk, IconeProibido, IconeRelogio } from "./icones";

export const ESTADO_MES: Record<
  EstadoMesSimples,
  { rotulo: string; curto: string; fundo: string; icone: ReactNode }
> = {
  pago: {
    rotulo: "Declarado e pago",
    curto: "Pago",
    fundo: "bg-ok-suave",
    icone: <IconeOk className="size-3.5 text-ok" />,
  },
  parcelado: {
    rotulo: "Declarado, débito parcelado",
    curto: "Parcelado",
    fundo: "bg-turquesa-suave",
    icone: <IconeOk className="size-3.5 text-turquesa" />,
  },
  "sem-valor": {
    rotulo: "Declarado, sem valor devido",
    curto: "Sem valor",
    fundo: "bg-ok-suave",
    icone: <IconeOk className="size-3.5 text-ok" />,
  },
  "sem-pagamento": {
    rotulo: "Declarado, sem DAS pago",
    curto: "Sem pagamento",
    fundo: "bg-alerta-suave",
    icone: <IconeRelogio className="size-3.5 text-alerta" />,
  },
  malha: {
    rotulo: "Declaração em malha",
    curto: "Malha",
    fundo: "bg-critico-suave",
    icone: <IconeProibido className="size-3.5 text-critico" />,
  },
  atrasada: {
    rotulo: "Sem declaração, prazo vencido",
    curto: "Atrasada",
    fundo: "bg-critico-suave",
    icone: <IconeAlerta className="size-3.5 text-critico" />,
  },
  "a-declarar": {
    rotulo: "A declarar (dentro do prazo)",
    curto: "A declarar",
    fundo: "bg-papel",
    icone: <IconeRelogio className="size-3.5 text-suave" />,
  },
  futuro: {
    rotulo: "Mês ainda não encerrado",
    curto: "—",
    fundo: "",
    icone: null,
  },
};

export function SeloMesSimples({ estado }: { estado: EstadoMesSimples }) {
  const s = ESTADO_MES[estado];
  return (
    <span
      className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-medium text-tinta ${s.fundo}`}
    >
      {s.icone}
      {s.rotulo}
    </span>
  );
}
