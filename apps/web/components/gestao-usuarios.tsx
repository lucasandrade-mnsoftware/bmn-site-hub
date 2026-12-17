"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

import { dataLocal } from "@/lib/formatar";
import type { UsuarioPainel } from "@/lib/tipos";

const campo =
  "w-full rounded-lg border border-linha bg-(--color-superficie) px-3 py-2 text-sm text-tinta focus:border-turquesa focus:outline-none focus:ring-2 focus:ring-turquesa/30";
const botaoPequeno =
  "rounded-full border border-linha px-3 py-1 text-xs font-medium text-tinta transition-colors hover:border-turquesa hover:text-turquesa disabled:opacity-50";

async function chamar(url: string, method: string, corpo: object): Promise<string | null> {
  try {
    const r = await fetch(url, {
      method,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(corpo),
    });
    if (r.ok) return null;
    const d = (await r.json().catch(() => null)) as { erro?: string; message?: string } | null;
    return d?.erro ?? d?.message ?? `Erro ${r.status}.`;
  } catch {
    return "Sem conexão com o painel.";
  }
}

/** Selo do papel: admin vê Configurações; colaborador usa o resto do painel. */
function Papel({ admin }: { admin: boolean }) {
  return admin ? (
    <span className="rounded-full bg-turquesa-suave px-2 py-0.5 text-xs font-medium text-turquesa">
      Admin
    </span>
  ) : (
    <span className="rounded-full bg-papel px-2 py-0.5 text-xs font-medium text-suave">
      Colaborador
    </span>
  );
}

/**
 * Usuários do painel (só admin). Criar com senha inicial, trocar o papel, desativar e
 * redefinir a senha. Desativar, trocar a senha ou o papel derruba as sessões da pessoa.
 */
export function GestaoUsuarios({ usuarios, euId }: { usuarios: UsuarioPainel[]; euId: number }) {
  const router = useRouter();
  const [novo, setNovo] = useState({ nome: "", email: "", admin: false, senha: "" });
  const [salvando, setSalvando] = useState(false);
  const [mensagem, setMensagem] = useState<{ ok: boolean; texto: string } | null>(null);
  const [ocupado, setOcupado] = useState<number | null>(null);
  const [senhaDe, setSenhaDe] = useState<number | null>(null);
  const [senhaNova, setSenhaNova] = useState("");
  const [minhaSenha, setMinhaSenha] = useState("");

  async function criar(e: React.FormEvent) {
    e.preventDefault();
    setSalvando(true);
    setMensagem(null);
    const erro = await chamar("/painel-api/usuarios", "POST", novo);
    setSalvando(false);
    if (erro) {
      setMensagem({ ok: false, texto: erro });
      return;
    }
    setMensagem({ ok: true, texto: `Usuário ${novo.email} criado. Passe a senha inicial a ele.` });
    setNovo({ nome: "", email: "", admin: false, senha: "" });
    router.refresh();
  }

  async function alterar(u: UsuarioPainel, corpo: object, sucesso: string) {
    setOcupado(u.id);
    setMensagem(null);
    const erro = await chamar(`/painel-api/usuarios/${u.id}`, "PATCH", corpo);
    setOcupado(null);
    setMensagem(erro ? { ok: false, texto: erro } : { ok: true, texto: sucesso });
    // A senha de confirmação nunca fica na tela, nem quando dá erro.
    setMinhaSenha("");
    if (!erro) {
      setSenhaDe(null);
      setSenhaNova("");
      router.refresh();
    }
  }

  return (
    <div className="space-y-6">
      <form onSubmit={criar} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <label className="block">
          <span className="mb-1 block text-xs font-medium text-suave">Nome</span>
          <input
            className={campo}
            required
            value={novo.nome}
            onChange={(e) => setNovo({ ...novo, nome: e.target.value })}
          />
        </label>
        <label className="block">
          <span className="mb-1 block text-xs font-medium text-suave">E-mail</span>
          <input
            type="email"
            className={campo}
            required
            value={novo.email}
            onChange={(e) => setNovo({ ...novo, email: e.target.value })}
          />
        </label>
        <label className="block">
          <span className="mb-1 block text-xs font-medium text-suave">Papel</span>
          <select
            className={campo}
            value={novo.admin ? "admin" : "colaborador"}
            onChange={(e) => setNovo({ ...novo, admin: e.target.value === "admin" })}
          >
            <option value="colaborador">Colaborador</option>
            <option value="admin">Admin</option>
          </select>
        </label>
        <label className="block">
          <span className="mb-1 block text-xs font-medium text-suave">
            Senha inicial · 10+ caracteres, letras e números
          </span>
          <input
            type="password"
            autoComplete="new-password"
            className={campo}
            required
            value={novo.senha}
            onChange={(e) => setNovo({ ...novo, senha: e.target.value })}
          />
        </label>
        <div className="sm:col-span-2 lg:col-span-4">
          <button
            type="submit"
            disabled={salvando}
            className="rounded-full bg-turquesa px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-oceano-claro disabled:opacity-60"
          >
            {salvando ? "Criando…" : "Criar usuário"}
          </button>
        </div>
      </form>

      {mensagem && (
        <p role="status" className={`text-sm ${mensagem.ok ? "text-ok" : "text-critico"}`}>
          {mensagem.texto}
        </p>
      )}

      <ul className="divide-y divide-grade text-sm">
        {usuarios.map((u) => {
          const eu = u.id === euId;
          return (
            <li key={u.id} className="py-3">
              <div className="flex flex-wrap items-center gap-3">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`font-medium ${u.ativo ? "text-tinta" : "text-apagado line-through"}`}
                    >
                      {u.nome}
                    </span>
                    <Papel admin={u.admin} />
                    {!u.ativo && <span className="text-xs text-critico">desativado</span>}
                    {eu && <span className="text-xs text-apagado">(você)</span>}
                  </div>
                  <div className="text-xs text-apagado">
                    {u.email} ·{" "}
                    {u.ultimoLogin ? `último acesso ${dataLocal(u.ultimoLogin)}` : "nunca entrou"}
                  </div>
                </div>
                {!eu && (
                  <div className="flex flex-wrap gap-2">
                    {u.ativo && (
                      <button
                        type="button"
                        className={botaoPequeno}
                        disabled={ocupado === u.id}
                        onClick={() =>
                          alterar(
                            u,
                            { admin: !u.admin },
                            `${u.nome} agora é ${u.admin ? "colaborador" : "admin"}.`,
                          )
                        }
                      >
                        {u.admin ? "Tornar colaborador" : "Tornar admin"}
                      </button>
                    )}
                    <button
                      type="button"
                      className={botaoPequeno}
                      disabled={ocupado === u.id}
                      onClick={() => {
                        setSenhaDe(senhaDe === u.id ? null : u.id);
                        setSenhaNova("");
                        setMinhaSenha("");
                      }}
                    >
                      Redefinir senha
                    </button>
                    <button
                      type="button"
                      className={botaoPequeno}
                      disabled={ocupado === u.id}
                      onClick={() =>
                        alterar(
                          u,
                          { ativo: !u.ativo },
                          `${u.nome} ${u.ativo ? "desativado" : "reativado"}.`,
                        )
                      }
                    >
                      {u.ativo ? "Desativar" : "Reativar"}
                    </button>
                  </div>
                )}
              </div>
              {senhaDe === u.id && (
                <form
                  className="mt-2 flex flex-wrap items-end gap-2"
                  onSubmit={(e) => {
                    e.preventDefault();
                    alterar(
                      u,
                      { senha: senhaNova, senhaAdmin: minhaSenha },
                      `Senha de ${u.nome} redefinida.`,
                    );
                  }}
                >
                  <label className="block">
                    <span className="mb-1 block text-xs font-medium text-suave">
                      Nova senha de {u.nome}
                    </span>
                    <input
                      type="password"
                      autoComplete="new-password"
                      className={campo}
                      required
                      value={senhaNova}
                      onChange={(e) => setSenhaNova(e.target.value)}
                    />
                  </label>
                  <label className="block">
                    <span className="mb-1 block text-xs font-medium text-suave">
                      Sua senha (confirmação)
                    </span>
                    <input
                      type="password"
                      autoComplete="current-password"
                      className={campo}
                      required
                      value={minhaSenha}
                      onChange={(e) => setMinhaSenha(e.target.value)}
                    />
                  </label>
                  <button type="submit" className={botaoPequeno} disabled={ocupado === u.id}>
                    Salvar senha
                  </button>
                </form>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
