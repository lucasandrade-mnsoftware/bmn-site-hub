import type { Metadata } from "next";
import { redirect, unstable_rethrow } from "next/navigation";
import { Suspense } from "react";

import { FormCertificado } from "@/components/form-certificado";
import { GestaoUsuarios } from "@/components/gestao-usuarios";
import { CabecalhoPagina, Cartao } from "@/components/ui";
import { ValidadeCertificado } from "@/components/validade-certificado";
import { usuarioAtual } from "@/lib/api";
import { listarCertificados, listarUsuariosPainel } from "@/lib/dados";

export const metadata: Metadata = { title: "Configurações" };

/** Configurações do painel. Só administradores (a API também confere). */
export default function PaginaConfiguracoes() {
  return (
    <>
      <CabecalhoPagina
        titulo="Configurações"
        descricao="Opções do escritório. Só administradores."
      />
      <Suspense fallback={<div className="h-64 animate-pulse rounded-2xl bg-white" />}>
        <Conteudo />
      </Suspense>
    </>
  );
}

async function Conteudo() {
  const usuario = await usuarioAtual();
  if (!usuario) redirect("/login");
  if (!usuario.admin) {
    return (
      <Cartao>
        <p className="py-6 text-center text-sm text-suave">
          Só administradores acessam as configurações.
        </p>
      </Cartao>
    );
  }

  const [certificados, usuarios] = await Promise.all([
    listarCertificados().catch((e: unknown) => {
      unstable_rethrow(e);
      return null;
    }),
    listarUsuariosPainel().catch((e: unknown) => {
      unstable_rethrow(e);
      return null;
    }),
  ]);

  return (
    <div className="space-y-6">
      <Cartao
        titulo="Usuários"
        descricao="Quem entra no painel. Admin vê as Configurações; colaborador usa o resto."
      >
        {usuarios === null ? (
          <p className="text-sm text-critico">Não foi possível carregar os usuários.</p>
        ) : (
          <GestaoUsuarios usuarios={usuarios} euId={usuario.id} />
        )}
      </Cartao>
      <CertificadoEscritorio certificados={certificados} />
    </div>
  );
}

function CertificadoEscritorio({
  certificados,
}: {
  certificados: Awaited<ReturnType<typeof listarCertificados>> | null;
}) {
  const atual = certificados?.find(
    (c) => c.cliente === null && (c.status === "ativo" || c.status === "vencido"),
  );
  return (
    <Cartao
      titulo="Certificado digital do escritório"
      descricao="e-CNPJ da BMN. Enviar outro substitui o atual; arquivo e senha ficam cifrados no Infisical."
    >
      {certificados === null ? (
        <p className="mb-4 text-sm text-critico">Não foi possível carregar o certificado atual.</p>
      ) : atual ? (
        <dl className="mb-5 grid gap-3 text-sm sm:grid-cols-3">
          <div>
            <dt className="text-xs text-suave">Titular</dt>
            <dd>{atual.titularNome ?? "—"}</dd>
            <dd className="text-xs text-apagado">{atual.titularDocumento}</dd>
          </div>
          <div>
            <dt className="text-xs text-suave">Validade</dt>
            <dd>
              <ValidadeCertificado c={atual} />
            </dd>
          </div>
          <div>
            <dt className="text-xs text-suave">Enviado</dt>
            <dd>
              {new Date(atual.dataUpload).toLocaleDateString("pt-BR")} · {atual.enviadoPor}
            </dd>
          </div>
        </dl>
      ) : (
        <p className="mb-4 text-sm text-suave">Nenhum certificado do escritório guardado ainda.</p>
      )}
      <FormCertificado escritorio />
    </Cartao>
  );
}
