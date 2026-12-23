"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

/**
 * A tela virtual do robô (noVNC) por cima da página: a pessoa marca o captcha do SISPAR
 * e o robô faz o resto. `url` vem do servidor (PGFN_TELA_URL).
 * shortcut: a senha do VNC vai na URL para quem está logado no painel; trocar por um token
 * de uso único quando houver mais gente usando.
 */
export function TelaSispar({
  url,
  titulo = "SISPAR · guia da PGFN",
  dica = "Marque o captcha; o robô consulta, emite e salva sozinho. Fecha quando terminar.",
  cancelarEm,
}: {
  url: string;
  titulo?: string;
  dica?: string;
  /** Rota do painel-api que cancela o pedido (botão no próprio modal, que cobre a página). */
  cancelarEm?: string;
}) {
  const router = useRouter();
  // Abre sozinha assim que o robô abre a janela (pedido "rodando"); fechada, some até recarregar.
  const [aberta, setAberta] = useState(true);
  // Aberta: atualiza a página; quando o robô termina, o pedido deixa de estar "rodando",
  // este componente sai da tela e o modal fecha sozinho.
  useEffect(() => {
    if (!aberta) return;
    const t = setInterval(() => router.refresh(), 3_000);
    return () => clearInterval(t);
  }, [aberta, router]);
  return (
    <>
      {aberta && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={titulo}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm"
        >
          {/* Cartão no tamanho da tela virtual (1366×768), menor que a página. */}
          <div className="flex w-full max-w-5xl flex-col overflow-hidden rounded-2xl bg-(--color-superficie) shadow-2xl ring-1 ring-linha">
            <div className="flex items-center justify-between gap-3 border-b border-linha px-4 py-3">
              <div className="min-w-0">
                <p className="text-sm font-semibold text-tinta">{titulo}</p>
                <p className="text-xs text-suave">{dica}</p>
              </div>
              {cancelarEm && (
                <button
                  type="button"
                  onClick={async () => {
                    if (!confirm("Cancelar o pedido em andamento?")) return;
                    const r = await fetch(cancelarEm, { method: "POST" }).catch(() => null);
                    if (!r?.ok) {
                      const d = (await r?.json().catch(() => null)) as { erro?: string } | null;
                      alert(`Não cancelou: ${d?.erro ?? (r ? `HTTP ${r.status}` : "sem conexão")}`);
                      return;
                    }
                    setAberta(false);
                    router.refresh();
                  }}
                  className="ml-auto shrink-0 rounded-full px-3 py-1.5 text-xs font-medium text-critico ring-1 ring-linha transition-colors hover:bg-papel"
                >
                  Cancelar pedido
                </button>
              )}
              <button
                type="button"
                onClick={() => setAberta(false)}
                aria-label="Fechar"
                className="grid size-8 shrink-0 place-items-center rounded-lg text-suave ring-1 ring-linha transition-colors hover:text-tinta"
              >
                ✕
              </button>
            </div>
            <iframe src={url} title={titulo} className="aspect-[1366/768] w-full bg-black" />
          </div>
        </div>
      )}
    </>
  );
}
