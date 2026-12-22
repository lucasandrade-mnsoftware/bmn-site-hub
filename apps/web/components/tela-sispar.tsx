"use client";

import { useState } from "react";

/**
 * A tela virtual do robô (noVNC) por cima da página: a pessoa marca o captcha do SISPAR
 * e o robô faz o resto. `url` vem do servidor (PGFN_TELA_URL).
 * shortcut: a senha do VNC vai na URL para quem está logado no painel; trocar por um token
 * de uso único quando houver mais gente usando.
 */
export function TelaSispar({ url }: { url: string }) {
  const [aberta, setAberta] = useState(false);
  return (
    <>
      <button
        type="button"
        onClick={() => setAberta(true)}
        className="rounded-lg bg-turquesa px-3 py-1.5 text-xs font-semibold text-white hover:bg-oceano-claro"
      >
        Abrir tela do SISPAR
      </button>
      {aberta && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Tela do SISPAR"
          className="fixed inset-0 z-50 flex flex-col bg-black/70 p-3 sm:p-6"
        >
          <div className="mb-2 flex items-center justify-between gap-3 text-sm text-white">
            <span>Marque o captcha; o robô consulta, emite e salva sozinho.</span>
            <button
              type="button"
              onClick={() => setAberta(false)}
              className="rounded-lg bg-white/15 px-3 py-1.5 font-medium hover:bg-white/25"
            >
              Fechar
            </button>
          </div>
          <iframe
            src={url}
            title="Tela do SISPAR"
            className="min-h-0 w-full flex-1 rounded-xl bg-black"
          />
        </div>
      )}
    </>
  );
}
