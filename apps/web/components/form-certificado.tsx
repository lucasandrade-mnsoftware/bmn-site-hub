"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

import type { ClienteLista } from "@/lib/tipos";
import { CampoArquivoPfx } from "./campo-arquivo";

const campo =
  "w-full rounded-lg border border-linha bg-(--color-superficie) px-3 py-2.5 text-sm text-tinta focus:border-turquesa focus:outline-none focus:ring-2 focus:ring-turquesa/30";

/** Arquivo → base64, sem o prefixo "data:...;base64,". */
function base64(arquivo: File): Promise<string> {
  return new Promise((ok, erro) => {
    const leitor = new FileReader();
    leitor.onload = () => ok(String(leitor.result).split(",")[1] ?? "");
    leitor.onerror = () => erro(leitor.error);
    leitor.readAsDataURL(arquivo);
  });
}

/**
 * Manda o certificado à API (que confere a senha e cifra no Infisical).
 * `cliente` nulo = certificado do escritório. Também usado no cadastro de cliente novo.
 */
export async function enviarCertificado(
  arquivo: File,
  senha: string,
  cliente: string | null,
): Promise<{ ok: boolean; texto: string }> {
  try {
    const r = await fetch("/painel-api/certificados", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ pfxBase64: await base64(arquivo), senha, cliente }),
    });
    const d = (await r.json().catch(() => null)) as { erro?: string; titularNome?: string } | null;
    if (!r.ok) return { ok: false, texto: d?.erro ?? `Erro ${r.status}.` };
    return { ok: true, texto: `Certificado de ${d?.titularNome ?? "titular"} guardado.` };
  } catch {
    return { ok: false, texto: "Sem conexão com o painel." };
  }
}

/**
 * Envio de certificado A1. O arquivo e a senha vão direto à API (pelo repasse do painel),
 * que confere a senha e guarda tudo cifrado no Infisical. Nada fica no navegador.
 */
export function FormCertificado(
  props: { clientes: ClienteLista[] } | { cliente: string } | { escritorio: true },
) {
  const router = useRouter();
  const [arquivo, setArquivo] = useState<File | null>(null);
  const [senha, setSenha] = useState("");
  const fixo = "cliente" in props ? props.cliente : null;
  const [cliente, setCliente] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [mensagem, setMensagem] = useState<{ ok: boolean; texto: string } | null>(null);

  async function enviar(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!arquivo) return;
    const form = e.currentTarget;
    setEnviando(true);
    setMensagem(null);
    const resultado = await enviarCertificado(arquivo, senha, fixo ?? (cliente || null));
    setEnviando(false);
    setMensagem(resultado);
    if (!resultado.ok) return;
    setSenha("");
    setArquivo(null);
    form.reset();
    router.refresh();
  }

  return (
    <form onSubmit={enviar} className="grid gap-4 sm:grid-cols-2">
      <CampoArquivoPfx arquivo={arquivo} aoMudar={setArquivo} />
      <label className="block">
        <span className="mb-1 block text-xs font-medium text-suave">Senha do certificado</span>
        <input
          type="password"
          autoComplete="off"
          required
          className={campo}
          value={senha}
          onChange={(e) => setSenha(e.target.value)}
        />
      </label>
      {"clientes" in props && (
        <label className="block sm:col-span-2">
          <span className="mb-1 block text-xs font-medium text-suave">De quem é</span>
          <select className={campo} value={cliente} onChange={(e) => setCliente(e.target.value)}>
            <option value="">Escritório (BMN)</option>
            {props.clientes.map((c) => (
              <option key={c.cnpj} value={c.cnpj}>
                {c.nome}
              </option>
            ))}
          </select>
        </label>
      )}
      <div className="flex flex-wrap items-center gap-3 sm:col-span-2">
        <button
          type="submit"
          disabled={enviando || !arquivo}
          className="rounded-full bg-turquesa px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-oceano-claro disabled:opacity-60"
        >
          {enviando ? "Enviando…" : "Guardar certificado"}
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
