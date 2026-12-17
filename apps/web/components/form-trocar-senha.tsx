"use client";

import { useState } from "react";

const campo =
  "w-full rounded-lg border border-linha bg-(--color-superficie) px-3 py-2.5 text-sm text-tinta focus:border-turquesa focus:outline-none focus:ring-2 focus:ring-turquesa/30";

/** Troca a própria senha: pede a atual, a nova e a repetição. As outras sessões caem. */
export function FormTrocarSenha() {
  const [atual, setAtual] = useState("");
  const [nova, setNova] = useState("");
  const [repetida, setRepetida] = useState("");
  const [salvando, setSalvando] = useState(false);
  const [mensagem, setMensagem] = useState<{ ok: boolean; texto: string } | null>(null);

  async function salvar(e: React.FormEvent) {
    e.preventDefault();
    setMensagem(null);
    if (nova !== repetida) {
      setMensagem({ ok: false, texto: "A senha nova e a repetição não conferem." });
      return;
    }
    setSalvando(true);
    try {
      const r = await fetch("/conta/senha", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ senhaAtual: atual, senhaNova: nova }),
      });
      if (!r.ok) {
        const d = (await r.json().catch(() => null)) as { erro?: string } | null;
        setMensagem({ ok: false, texto: d?.erro ?? `Erro ${r.status}.` });
        return;
      }
      setMensagem({
        ok: true,
        texto: "Senha trocada. Outros aparelhos em que você estava logado foram desconectados.",
      });
      setNova("");
      setRepetida("");
    } catch {
      setMensagem({ ok: false, texto: "Sem conexão com o painel." });
    } finally {
      // A senha atual nunca fica na tela.
      setAtual("");
      setSalvando(false);
    }
  }

  return (
    <form onSubmit={salvar} className="max-w-md space-y-4">
      <label className="block">
        <span className="mb-1 block text-xs font-medium text-suave">Senha atual</span>
        <input
          type="password"
          autoComplete="current-password"
          required
          className={campo}
          value={atual}
          onChange={(e) => setAtual(e.target.value)}
        />
      </label>
      <label className="block">
        <span className="mb-1 block text-xs font-medium text-suave">
          Senha nova · 10+ caracteres, letras e números
        </span>
        <input
          type="password"
          autoComplete="new-password"
          required
          className={campo}
          value={nova}
          onChange={(e) => setNova(e.target.value)}
        />
      </label>
      <label className="block">
        <span className="mb-1 block text-xs font-medium text-suave">Repita a senha nova</span>
        <input
          type="password"
          autoComplete="new-password"
          required
          className={campo}
          value={repetida}
          onChange={(e) => setRepetida(e.target.value)}
        />
      </label>
      <div className="flex flex-wrap items-center gap-3">
        <button
          type="submit"
          disabled={salvando}
          className="rounded-full bg-turquesa px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-oceano-claro disabled:opacity-60"
        >
          {salvando ? "Salvando…" : "Trocar senha"}
        </button>
        {mensagem && (
          <p role="status" className={`text-sm ${mensagem.ok ? "text-ok" : "text-critico"}`}>
            {mensagem.texto}
          </p>
        )}
      </div>
    </form>
  );
}
