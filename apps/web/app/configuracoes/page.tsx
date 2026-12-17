import type { Metadata } from "next";
import Link from "next/link";
import { redirect, unstable_rethrow } from "next/navigation";
import { Suspense } from "react";

import { FormCertificado } from "@/components/form-certificado";
import { FormCliente } from "@/components/form-cliente";
import { GestaoUsuarios } from "@/components/gestao-usuarios";
import { CabecalhoPagina, Cartao } from "@/components/ui";
import { ValidadeCertificado } from "@/components/validade-certificado";
import { usuarioAtual } from "@/lib/api";
import { listarCertificados, listarEquipe, listarUsuariosPainel, obterCliente } from "@/lib/dados";
import { documento } from "@/lib/formatar";

export const metadata: Metadata = { title: "Configurações" };

/** Configurações do painel. Só administradores (a API também confere). */
export default function PaginaConfiguracoes() {
  return (
    <>
      <CabecalhoPagina
        titulo="Configurações"
        descricao="Opções do escritório. Só administradores."
      />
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
      <MinhaEmpresa certificados={certificados} />
    </div>
  );
}

/**
 * A empresa do escritório é um cliente como os outros (aparece nas guias pelo regime e por
 * "Tem funcionários"). Qual é: o CNPJ do certificado do escritório.
 */
async function MinhaEmpresa({
  certificados,
}: {
  certificados: Awaited<ReturnType<typeof listarCertificados>> | null;
}) {
  const atual = certificados?.find(
    (c) => c.cliente === null && (c.status === "ativo" || c.status === "vencido"),
  );
  const cnpj = atual?.titularDocumento?.length === 14 ? atual.titularDocumento : null;
  const titulo = "Minha empresa";
  const descricao =
    "Os dados do escritório, editados como um cliente: entra nas guias (Simples, MEI, DCTFWeb) pelo regime e por Tem funcionários.";
  if (!cnpj) {
    return (
      <Cartao titulo={titulo} descricao={descricao}>
        <p className="text-sm text-suave">
          Envie acima o e-CNPJ do escritório: é por ele que o painel sabe qual é a sua empresa.
        </p>
      </Cartao>
    );
  }
  const [cliente, equipe] = await Promise.all([
    obterCliente(cnpj).catch((e: unknown) => {
      unstable_rethrow(e);
      return undefined;
    }),
    listarEquipe().catch((e: unknown) => {
      unstable_rethrow(e);
      return [];
    }),
  ]);
  return (
    <Cartao titulo={titulo} descricao={descricao}>
      {cliente === undefined ? (
        <p className="text-sm text-critico">Não foi possível carregar os dados da empresa.</p>
      ) : cliente === null ? (
        <div className="space-y-3">
          <p className="text-sm text-suave">
            {documento(cnpj)} ainda não está no cadastro. Busque os dados e salve: a empresa passa a
            aparecer nas guias e é sincronizada como um cliente novo.
          </p>
          <FormCliente modo="novo" equipe={equipe} cnpjInicial={cnpj} />
        </div>
      ) : (
        <div className="space-y-3">
          <p className="text-xs text-suave">
            Também na{" "}
            <Link href={`/clientes/${cnpj}`} className="text-turquesa hover:underline">
              ficha do cliente
            </Link>
            .
          </p>
          <FormCliente modo="editar" cliente={cliente} equipe={equipe} />
        </div>
      )}
    </Cartao>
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
