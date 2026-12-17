import Image from "next/image";
import Link from "next/link";
import type { ReactNode } from "react";

import { AlternarModo } from "./alternar-modo";

/**
 * Cabeçalho fixo (como o da HubStrom): marca à esquerda e, à direita, claro/escuro, conta,
 * configurações (`atalhos`, vem do servidor) e Sair. A navegação fica na barra lateral;
 * abas de topo, quando houver, ficam dentro de cada página. Sempre escuro, nos dois modos.
 */
export function CabecalhoApp({ atalhos }: { atalhos?: ReactNode }) {
  return (
    <header className="sticky top-0 z-30 bg-[#04223a] text-white shadow-[0_1px_0_rgb(255_255_255/0.06)]">
      <div className="flex h-16 items-center gap-4 px-4 sm:px-6">
        <Link
          href="/"
          aria-label="Painel BMN, dashboard"
          className="flex shrink-0 items-center gap-3"
        >
          {/* Proporção do SVG oficial: 395 × 203 */}
          <Image
            src="/logo-bmn-white.svg"
            alt="BMN Contabilidade Estratégica"
            width={395}
            height={203}
            priority
            className="h-9 w-auto"
          />
          <span className="hidden text-xs font-semibold tracking-wider text-ciano uppercase sm:block">
            Painel fiscal
          </span>
        </Link>
        <div className="ml-auto flex items-center gap-1.5">
          <AlternarModo />
          {atalhos}
          <form action="/sair" method="post">
            <button
              type="submit"
              className="rounded-full px-3 py-1.5 text-sm font-medium text-white/75 transition-colors hover:bg-white/10 hover:text-white"
            >
              Sair
            </button>
          </form>
        </div>
      </div>
    </header>
  );
}
