import Link from "next/link";

import { usuarioAtual } from "@/lib/api";
import { IconeEngrenagem } from "./icones";

/** Engrenagem ao lado do "Sair": só aparece para administradores. */
export async function BotaoConfiguracoes() {
  const usuario = await usuarioAtual();
  if (!usuario?.admin) return null;
  return (
    <Link
      href="/configuracoes"
      aria-label="Configurações"
      title="Configurações"
      className="rounded-xl p-2 text-white/70 transition-colors hover:bg-white/10 hover:text-white"
    >
      <IconeEngrenagem className="size-5" />
    </Link>
  );
}
