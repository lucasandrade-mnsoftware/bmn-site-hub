"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";

/**
 * Ícone ao lado do "Sair" (Minha conta, Configurações). Fica destacado na própria página,
 * como os itens do menu; o contorno de foco só aparece na navegação por teclado.
 */
export function LinkIconeLateral({
  href,
  rotulo,
  children,
}: {
  href: string;
  rotulo: string;
  children: ReactNode;
}) {
  const ativo = usePathname()?.startsWith(href) ?? false;
  return (
    <Link
      href={href}
      aria-label={rotulo}
      title={rotulo}
      aria-current={ativo ? "page" : undefined}
      className={`rounded-xl p-2 transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ciano/60 ${
        ativo
          ? "bg-white/12 text-ciano shadow-sm"
          : "text-white/70 hover:bg-white/8 hover:text-white"
      }`}
    >
      {children}
    </Link>
  );
}
