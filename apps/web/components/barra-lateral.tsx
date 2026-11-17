"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Suspense } from "react";

import { IconeCertidao, IconeClientes, IconeNota, IconePainel, IconeParcelamento } from "./icones";

const ITENS = [
  { href: "/", rotulo: "Visão geral", Icone: IconePainel },
  { href: "/certidoes", rotulo: "Certidões", Icone: IconeCertidao },
  { href: "/notas", rotulo: "Notas fiscais", Icone: IconeNota },
  { href: "/nfse", rotulo: "NFS-e", Icone: IconeNota },
  { href: "/parcelamentos", rotulo: "Parcelamentos", Icone: IconeParcelamento },
  { href: "/clientes", rotulo: "Clientes", Icone: IconeClientes },
] as const;

/** Navegação: lateral fixa em telas largas, faixa no topo no celular. */
export function BarraLateral() {
  return (
    <aside className="bg-linear-to-b from-marinho to-oceano text-white lg:sticky lg:top-0 lg:flex lg:h-screen lg:w-64 lg:shrink-0 lg:flex-col">
      <div className="flex items-center justify-between px-5 py-4 lg:block lg:px-6 lg:py-8">
        <Link href="/" aria-label="Painel BMN — visão geral">
          {/* Proporção do SVG oficial: 395 × 203 */}
          <Image
            src="/logo-bmn-white.svg"
            alt="BMN Contabilidade Estratégica"
            width={395}
            height={203}
            priority
            className="h-10 w-auto lg:h-16"
          />
        </Link>
        <p className="text-xs font-medium tracking-wide text-ciano uppercase lg:mt-4">
          Painel fiscal
        </p>
      </div>

      <nav aria-label="Seções do painel" className="overflow-x-auto px-3 pb-3 lg:flex-1 lg:pb-0">
        {/*
          Em rota com parâmetro dinâmico (ex.: /parcelamentos/[cnpj]) o caminho só existe na
          requisição: usePathname suspende. Só o destaque do item ativo espera; o resto da
          barra continua pré-renderizado.
        */}
        <Suspense fallback={<Itens ativo={() => false} />}>
          <ItensComDestaque />
        </Suspense>
      </nav>

      <p className="hidden px-6 py-6 text-xs leading-relaxed text-white/50 lg:block">
        Clareza fiscal para decidir.
        <br />
        Estratégia para crescer.
      </p>
    </aside>
  );
}

function ItensComDestaque() {
  const caminho = usePathname();
  return <Itens ativo={(href) => (href === "/" ? caminho === "/" : caminho.startsWith(href))} />;
}

function Itens({ ativo }: { ativo: (href: string) => boolean }) {
  return (
    <ul className="flex gap-1 lg:flex-col">
      {ITENS.map(({ href, rotulo, Icone }) => (
        <li key={href}>
          <Link
            href={href}
            aria-current={ativo(href) ? "page" : undefined}
            className={`flex items-center gap-3 whitespace-nowrap rounded-xl px-3 py-2.5 text-sm font-medium transition-colors ${
              ativo(href)
                ? "bg-white/12 text-white shadow-sm"
                : "text-white/70 hover:bg-white/8 hover:text-white"
            }`}
          >
            <Icone className={`size-5 ${ativo(href) ? "text-ciano" : ""}`} />
            {rotulo}
          </Link>
        </li>
      ))}
    </ul>
  );
}
