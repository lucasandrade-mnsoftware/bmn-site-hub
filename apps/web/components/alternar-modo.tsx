"use client";

import { useEffect, useState } from "react";

type Modo = "claro" | "escuro";

/**
 * Botão de claro/escuro do topo (vale para o site inteiro). Grava o cookie "modo" e troca o
 * data-modo do <html>; sem escolha salva, o modo é o do sistema.
 */
export function AlternarModo() {
  const [modo, setModo] = useState<Modo | null>(null);

  // Lê o que o script do <head> aplicou (cookie) depois de montar.
  useEffect(() => {
    const m = document.documentElement.getAttribute("data-modo");
    if (m === "claro" || m === "escuro") setModo(m);
  }, []);

  function alternar() {
    // Sem escolha salva, o modo atual é o do sistema.
    const atual: Modo =
      modo ?? (window.matchMedia("(prefers-color-scheme: dark)").matches ? "escuro" : "claro");
    const novo: Modo = atual === "escuro" ? "claro" : "escuro";
    document.documentElement.setAttribute("data-modo", novo);
    // biome-ignore lint/suspicious/noDocumentCookie: preferência simples, lida no servidor
    document.cookie = `modo=${novo}; path=/; max-age=31536000; samesite=lax`;
    setModo(novo);
  }

  const escuro = modo === "escuro";
  return (
    <button
      type="button"
      onClick={alternar}
      aria-label={
        modo ? `Mudar para o modo ${escuro ? "claro" : "escuro"}` : "Alternar claro/escuro"
      }
      title="Modo claro / escuro"
      className="grid size-9 place-items-center rounded-full text-white/75 transition-colors hover:bg-white/10 hover:text-white"
    >
      {/* Sol no escuro (vai para o claro), lua no claro. */}
      {escuro ? (
        <svg
          viewBox="0 0 24 24"
          className="size-4"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
        >
          <title>Modo claro</title>
          <circle cx="12" cy="12" r="4" />
          <path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
        </svg>
      ) : (
        <svg
          viewBox="0 0 24 24"
          className="size-4"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
        >
          <title>Modo escuro</title>
          <path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z" />
        </svg>
      )}
    </button>
  );
}
