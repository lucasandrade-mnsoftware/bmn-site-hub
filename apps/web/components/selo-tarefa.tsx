/** Situação da tarefa em relação ao prazo: ícone + rótulo (nunca só a cor). */
import type { SituacaoPrazo } from "@zen/shared";
import type { ReactNode } from "react";

import { IconeAlerta, IconeOk, IconeProibido, IconeRelogio } from "./icones";

const SITUACAO_TAREFA: Record<SituacaoPrazo, { rotulo: string; fundo: string; icone: ReactNode }> =
  {
    atrasada: {
      rotulo: "Atrasada",
      fundo: "bg-critico-suave",
      icone: <IconeAlerta className="size-3.5 text-critico" />,
    },
    "vence-hoje": {
      rotulo: "Vence hoje",
      fundo: "bg-alerta-suave",
      icone: <IconeRelogio className="size-3.5 text-alerta" />,
    },
    proxima: {
      rotulo: "Vence em breve",
      fundo: "bg-alerta-suave",
      icone: <IconeRelogio className="size-3.5 text-alerta" />,
    },
    "no-prazo": {
      rotulo: "No prazo",
      fundo: "bg-papel",
      icone: <IconeRelogio className="size-3.5 text-suave" />,
    },
    concluida: {
      rotulo: "Concluída",
      fundo: "bg-ok-suave",
      icone: <IconeOk className="size-3.5 text-ok" />,
    },
    dispensada: {
      rotulo: "Dispensada",
      fundo: "bg-papel",
      icone: <IconeProibido className="size-3.5 text-apagado" />,
    },
  };

export function SeloTarefa({ situacao }: { situacao: SituacaoPrazo }) {
  const s = SITUACAO_TAREFA[situacao];
  return (
    <span
      className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-medium text-tinta ${s.fundo}`}
    >
      {s.icone}
      {s.rotulo}
    </span>
  );
}
