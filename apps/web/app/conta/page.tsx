import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";

import { FormTrocarSenha } from "@/components/form-trocar-senha";
import { CabecalhoPagina, Cartao } from "@/components/ui";
import { usuarioAtual } from "@/lib/api";

export const metadata: Metadata = { title: "Minha conta" };

/** Minha conta: para qualquer usuário (admin ou colaborador). */
export default function PaginaConta() {
  return (
    <>
      <CabecalhoPagina titulo="Minha conta" />
      <Suspense
        fallback={<div className="h-64 animate-pulse rounded-2xl bg-(--color-superficie)" />}
      >
        <Conteudo />
      </Suspense>
    </>
  );
}

async function Conteudo() {
  const usuario = await usuarioAtual();
  if (!usuario) redirect("/login");
  return (
    <div className="space-y-6">
      <Cartao titulo="Dados">
        <dl className="grid gap-3 text-sm sm:grid-cols-3">
          <div>
            <dt className="text-xs text-suave">Nome</dt>
            <dd>{usuario.nome}</dd>
          </div>
          <div>
            <dt className="text-xs text-suave">E-mail</dt>
            <dd>{usuario.email}</dd>
          </div>
          <div>
            <dt className="text-xs text-suave">Papel</dt>
            <dd>{usuario.admin ? "Admin" : "Colaborador"}</dd>
          </div>
        </dl>
      </Cartao>
      <Cartao titulo="Trocar senha">
        <FormTrocarSenha />
      </Cartao>
    </div>
  );
}
