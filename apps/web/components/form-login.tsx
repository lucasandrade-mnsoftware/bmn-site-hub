"use client";

import { useSearchParams } from "next/navigation";
import { useState } from "react";

const campo =
  "w-full rounded-lg border border-linha bg-(--color-superficie) px-3 py-2.5 text-sm text-tinta focus:border-turquesa focus:outline-none focus:ring-2 focus:ring-turquesa/30";

export function FormLogin() {
  const params = useSearchParams();
  const [email, setEmail] = useState("");
  const [senha, setSenha] = useState("");
  const [erro, setErro] = useState<string | null>(null);
  const [entrando, setEntrando] = useState(false);

  // Só volta para caminhos internos (evita redirecionar para outro site).
  const para = params.get("para");
  const destino = para?.startsWith("/") && !para.startsWith("//") ? para : "/";

  async function entrar(e: React.FormEvent) {
    e.preventDefault();
    setErro(null);
    setEntrando(true);
    try {
      const r = await fetch("/login/entrar", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, senha }),
      });
      if (!r.ok) {
        const d = (await r.json().catch(() => null)) as { erro?: string } | null;
        setErro(d?.erro ?? "Não foi possível entrar.");
        setEntrando(false);
        return;
      }
      // Navegação completa (não a do router): o cache do Next guardou as páginas como
      // "redireciona para /login" enquanto não havia sessão, e a navegação interna as
      // reaproveitaria, voltando para cá.
      window.location.assign(destino);
      return;
    } catch {
      setErro("Sem conexão com o painel.");
      setEntrando(false);
    }
    // Sucesso: fica em "Entrando…" até a página nova carregar.
  }

  return (
    <form onSubmit={entrar} className="mt-6 space-y-4">
      <label className="block">
        <span className="mb-1 block text-xs font-medium text-suave">E-mail</span>
        <input
          type="email"
          autoComplete="username"
          required
          className={campo}
          value={email}
          onChange={(e) => setEmail(e.target.value)}
        />
      </label>
      <label className="block">
        <span className="mb-1 block text-xs font-medium text-suave">Senha</span>
        <input
          type="password"
          autoComplete="current-password"
          required
          className={campo}
          value={senha}
          onChange={(e) => setSenha(e.target.value)}
        />
      </label>
      {erro && (
        <p role="alert" className="text-sm text-critico">
          {erro}
        </p>
      )}
      <button
        type="submit"
        disabled={entrando}
        className="w-full rounded-full bg-turquesa px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-oceano-claro disabled:opacity-60"
      >
        {entrando ? "Entrando…" : "Entrar"}
      </button>
    </form>
  );
}
